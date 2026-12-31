import os
import time
from google import genai
from google.genai import errors, types
from pydantic import BaseModel

MODEL = "gemini-3.5-flash-lite"

# AI가 찾아낼 청소 불량 항목과 한글 이름
VIOLATION_LABELS = {
    "TISSUE": "휴지",
    "CAN": "캔",
    "VINYL": "비닐",
    "DRINK_STAIN": "음료 얼룩",
    "PLASTIC_TRASH": "플라스틱 쓰레기",
    "DISH_REMAINS": "음식물 또는 식기 잔여",
    "UNAPPROVED_ITEM": "허용되지 않은 물품",
}


class Violation(BaseModel):
    type: str
    label: str
    count: int
    item_name: str = ""  # 실제 식별된 물품명 (예: "스마트폰", "종이컵", "물병")
    location: str = ""   # 테이블 상판 내 위치 (예: "좌측 상단", "중앙", "우측 하단")


class AIResult(BaseModel):
    table_id: str
    image_quality: str  # GOOD, BLURRY, PARTIAL, UNUSABLE
    violations: list[Violation]
    reason: str
    confidence: float
    detected_table_id: str | None = None  # 사진 속 책상 번호표 자동 인식 결과
    has_person: bool = False  # 사람 얼굴이 찍혔는지 여부 (손·팔만 보이는 건 제외)


class TableIdDetection(BaseModel):
    detected_table_id: str | None = None
    confidence: float = 0.0


PROMPT = """너는 학교 테이블 청소 상태 검수원이다. 사진 1장에는 테이블 {table_id} 하나만 있다.
- 검사 대상은 테이블 상판이다. 상판 밖 배경과 테이블 자체의 고정 구조물은 제외한다.
- 상판에 놓인 물품 중 노트북, 유선·무선 이어폰, 유선·무선 마우스만 허용한다. 이 물품 자체는 violations에 넣지 않는다.
- 그 외 물품은 수량과 정리 상태에 관계없이 위반이다. 휴대폰, 태블릿, 책, 필기구, 물병, 별도 충전기 등은 UNAPPROVED_ITEM으로 기록한다. 목록에 예시가 없는 물품도 동일하게 처리한다.
- 청소 불량은 TISSUE(휴지), CAN(캔), VINYL(비닐), DRINK_STAIN(음료 얼룩), PLASTIC_TRASH(플라스틱 쓰레기), DISH_REMAINS(음식물 또는 식기 잔여) 유형으로 기록한다. 같은 항목을 중복 기록하지 않는다.
- 작은 휴지 조각, 투명한 비닐·플라스틱, 옅은 음료 얼룩, 상판 가장자리 소지품까지 빠짐없이 꼼꼼히 탐지한다.
- 각 violation에는 실제 식별한 물품 이름(item_name, 예: "생수병", "구겨진 휴지")과 상판 내 대략적 위치(location, 예: "좌측 상단", "중앙", "우측 하단")를 함께 기록한다.
- 사진 속에 테이블 번호표(예: A-01, B-03)가 보이면 detected_table_id에 "A-01" 형식으로 적고, 보이지 않으면 null로 쓴다.
- 사진이 흐리면 image_quality="BLURRY", 테이블이 잘리거나 가려지면 "PARTIAL", 판단 불가면 "UNUSABLE", 정상이면 "GOOD"으로 쓴다.
- 물품 종류가 불분명해 허용 여부를 확인할 수 없으면 추측으로 위반을 등록하지 않는다. 확인된 위반이 없고 이 불확실성이 판정에 영향을 주면 confidence를 0.7 미만으로 기록해 관리자 검토로 넘긴다.
- 사진에 사람의 얼굴이 보이면(일부만 보여도) has_person=true로 쓴다. 손·팔·몸만 보이고 얼굴이 없으면 false로 쓴다.
- 문제가 없으면 violations는 빈 배열([])로 쓴다.
- reason에는 판정 근거를 한국어 한 문장으로 쓴다. 허용되지 않은 물품이 보이면 실제로 식별한 물품 이름을, 검토가 필요하면 불확실한 부분을 적는다.
- confidence는 0.0 ~ 1.0 사이의 확신도다.
- table_id에는 "{table_id}"를 그대로 쓴다."""


TABLE_DETECT_PROMPT = """사진 속 교실 테이블 위에 붙어 있는 테이블 번호표나 라벨(예: A-01, B-03, A1 등)을 읽어라.
- 번호표가 명확히 보이면 detected_table_id에 "구역-번호"(예: "A-01") 형식으로 쓰고 confidence를 0.0~1.0으로 기록한다.
- 번호표가 보이지 않거나 읽을 수 없으면 detected_table_id는 null, confidence는 0.0으로 쓴다."""


PERSON_REASON = "사진에 사람 얼굴이 찍혀 있어 책상만 나오도록 다시 제출해야 합니다."

RETRY_DELAYS = (1, 3)  # 실패 후 기다릴 초. 최대 3번 시도한다.


def is_transient(exc: Exception) -> bool:
    """잠깐 기다리면 풀리는 오류(서버 오류, 요청 한도 초과)인지 판단한다."""
    if isinstance(exc, errors.ServerError):
        return True
    return isinstance(exc, errors.ClientError) and getattr(exc, "code", None) == 429


def generate_with_retry(client, **kwargs):
    """Gemini 호출이 일시적으로 실패하면 잠시 후 다시 시도한다."""
    for delay in (*RETRY_DELAYS, None):
        try:
            return client.models.generate_content(**kwargs)
        except Exception as exc:
            if delay is None or not is_transient(exc):
                raise
            time.sleep(delay)


def judge(result: AIResult) -> str:
    """AI 판독 결과를 받아 최종 상태(PASS / FAIL / REVIEW)를 결정한다."""
    # 0. 얼굴이 찍힌 사진은 판독하지 않고 관리자 확인(REVIEW)으로 넘긴다 (개인정보 보호)
    if result.has_person:
        return "REVIEW"
    # 1. 사진 품질이 좋지 않거나 AI 확신도가 0.7 미만이면 관리자가 직접 확인(REVIEW)
    if result.image_quality != "GOOD" or result.confidence < 0.7:
        return "REVIEW"
    # 2. 청소 불량 항목이 하나라도 있으면 불합격(FAIL)
    if len(result.violations) > 0:
        return "FAIL"
    # 3. 아무 문제 없으면 통과(PASS)
    return "PASS"


def analyze(image_bytes: bytes, mime_type: str, table_id: str) -> AIResult:
    """사진 1장을 Gemini에 보내 판독 결과를 받아온다."""
    client = genai.Client(api_key=os.getenv("API_KEY"))
    prompt = PROMPT.format(table_id=table_id)

    response = generate_with_retry(
        client,
        model=MODEL,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=AIResult,
        ),
    )

    result = AIResult.model_validate_json(response.text)
    result.table_id = table_id
    if result.has_person:
        result.reason = PERSON_REASON
    for v in result.violations:
        if v.type in VIOLATION_LABELS:
            v.label = VIOLATION_LABELS[v.type]
    return result


def detect_table_id(image_bytes: bytes, mime_type: str) -> str | None:
    """책상 지정이 누락된 사진에서 테이블 번호표(예: A-01)를 AI 비전으로 자동 인식한다."""
    api_key = os.getenv("API_KEY")
    if not api_key:
        return None
    client = genai.Client(api_key=api_key)
    response = generate_with_retry(
        client,
        model=MODEL,
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            TABLE_DETECT_PROMPT,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=TableIdDetection,
        ),
    )
    detected = TableIdDetection.model_validate_json(response.text)
    if detected.detected_table_id and detected.confidence >= 0.7:
        return detected.detected_table_id
    return None
