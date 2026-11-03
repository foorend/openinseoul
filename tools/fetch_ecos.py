#!/usr/bin/env python3
"""한국은행 ECOS → src/econ-data.js

커피 소비자물가지수 2년 변화(마트 커피 제품·카페 커피)와 한국은행 기준금리를 받는다.
화면 참고값이라 게임 계산에는 쓰지 않는다. 키는 .env의 ECOS_API_KEY(출력하지 않는다).
시즌을 시작할 때 fetch_public_data.py와 함께 저장소 폴더에서 실행한다(ADR-029):  python3 tools/fetch_ecos.py
"""
import datetime, json, re, urllib.parse, urllib.request

env = dict(re.findall(r"(?m)^\s*([A-Z_]+)\s*=\s*(.*?)\s*$", open(".env", encoding="utf-8").read()))
API = f"https://ecos.bok.or.kr/api/StatisticSearch/{urllib.parse.quote(env['ECOS_API_KEY'], safe='')}/json/kr/1/100"
today = datetime.date.today()
START, END = f"{today.year - 3}{today.month:02d}", today.strftime("%Y%m")


def monthly(stat, item):
    """{YYYYMM: 값} — 최근 3년 월별."""
    j = json.loads(urllib.request.urlopen(f"{API}/{stat}/M/{START}/{END}/{item}", timeout=30).read())
    rows = j.get("StatisticSearch", {}).get("row")
    if not rows:
        raise SystemExit(f"ECOS {stat}/{item}: {j.get('RESULT', {}).get('MESSAGE', '응답 없음')}")
    return {r["TIME"]: float(r["DATA_VALUE"]) for r in rows}


# 901Y009 소비자물가지수(2020=100, 원 작성기관 국가데이터처): A02101 커피(가공식품) = 마트에서 사는 커피 제품,
# K01133 커피(외식) = 카페에서 사 마시는 커피. 카페의 원두 매입가가 아니다.
goods, cafe = monthly("901Y009", "A02101"), monthly("901Y009", "K01133")
rates = monthly("722Y001", "0101000")  # 한국은행 기준금리(연%). 대출금리가 아니다.
latest = min(max(goods), max(cafe))
base = f"{int(latest[:4]) - 2}{latest[4:]}"
rate_month = max(rates)
change = lambda series: round(100 * (series[latest] / series[base] - 1), 1)
month = lambda ym: f"{ym[:4]}-{ym[4:]}"

econ = {
    "provider": "한국은행 경제통계시스템(ECOS)", "url": "https://ecos.bok.or.kr/", "fetchedAt": today.isoformat(),
    "coffee": {"from": month(base), "to": month(latest), "goods": change(goods), "cafe": change(cafe),
               "index": {"goods": [goods[base], goods[latest]], "cafe": [cafe[base], cafe[latest]]}},
    "baseRate": {"month": month(rate_month), "value": rates[rate_month]},
}
out = "// 자동 생성: tools/fetch_ecos.py — 직접 고치지 말고 스크립트를 다시 실행하세요.\n"
out += f"export const ECON = {json.dumps(econ, ensure_ascii=False, indent=2)};\n"
open("src/econ-data.js", "w", encoding="utf-8").write(out)
print(f"커피 물가 {month(base)}→{month(latest)}: 마트 제품 {econ['coffee']['goods']:+}% · 카페 {econ['coffee']['cafe']:+}% / 기준금리 {month(rate_month)} {rates[rate_month]}%")
