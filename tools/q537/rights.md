# Q5.36 자료 권리 재검토와 Q5.37 적용 결과

**현재 파일을 외부 초대 베타에 제공하는 판단은 보류한다.** 초대 후보 3곳 모두 시세로 계산한 개별 배수와 타 기관 통계, 작성기관이 비어 있는 통계를 쓴다. 로그인 뒤 제공하는 파일도 이용자가 저장할 수 있다. 무료 초대가 각 제공처의 비영리·개인 이용 조건을 충족하는지는 확인되지 않았다.

확인일은 **2026-12-27 UTC, 한국 시간 12월 28일**이다. 아래 공식 공개 조건과 한국은행 표 메타데이터를 재확인했다. 이는 각 시계열의 수집일이나 허가일이 아니다. ECOS 지침과 공공누리 제1유형은 공식 사이트의 검색 색인 본문으로 확인했다. 서비스 계정별 계약서, 기관의 별도 승인서, 법률 의견은 확보하지 않았다. 문의를 보내지 않았다. **조건부**는 해당 범위에서 요건을 갖추면 쓸 수 있다는 뜻이다. **미확인**은 현재 방식의 허용 여부가 남았다는 뜻이다.

## 검토 대상과 두 관점

`b51dbe8634fc622014923ef2c9f944448ac8753b`에서 출발한 작업본의 [활성 목록](../../landing/lib/active-catalog.json)과 `landing/public/engine`을 Q5.32 대장 및 당시 초대 빌드와 대조했다. 여기서는 자료 권리와 출처 문구를 검토했다. 사용자 시험과 계산 기능의 승인 판정은 이 검토에 포함하지 않는다.

**금융 초보자 관점에서 문제 발견.** 한솔케미칼의 과산화수소 출하량에 상승과 하락을 번갈아 고른다고 보고 근거 문구를 읽었다. “한국은행에서 제공하는”만 보면 통계를 만든 기관과 회사 출하량의 차이를 알기 어렵다. 상승에는 “국가데이터처가 집계한 국내 과산화수소 출하량을 참고했어요. 한솔케미칼의 판매량은 다르게 움직일 수 있어요.”, 하락에는 “과산화수소보다 넓은 기타화학제품의 수출 물량을 참고했어요.”를 제안한다. 티사이언티픽 요금 하락에는 “가전 수리도 포함한 가격 통계예요. 비교한 다섯 기간에 모두 올라서, 내릴 때는 그만큼 오른 가격이 원래대로 돌아간다고 가정했어요.”라고 한계를 함께 밝힌다. 표기 제안이며 실제 이해도는 미검증이다.

**금융 전문가 관점에서 문제 발견.** 한솔케미칼 `q21-014680-precise-volume`의 상승은 국가데이터처 901Y039, 하락은 한국은행 403Y002로 다르다. 티사이언티픽 `057680-q537-maintenance-price`는 404Y014의 510112AA를 사용한다. 상승 5구간, 하락 0구간이다. 보통 상승 4.1982%에서 1 ÷ 1.041982007711 − 1 ≈ −4.0291%로 하락 가정과 일치하며 독립 관측은 아니다. [배수 출처 문구](../../landing/lib/report-types.ts#L89)는 금융위와 OpenDART를 표시한다. 원제공자 한국거래소와 산출 주체 나루, 기준월·표본·주식 변동 조정, 적용할 재이용 조건도 구분해야 한다.

| 초대 후보 | 타 기관 작성 통계와 한국은행 경유 경로 | 작성기관 공란 | 공통 월말 수 PER / PBR |
| --- | --- | --- | --- |
| 농심 004370 | 국가데이터처 [901Y100](https://ecos.bok.or.kr/api/StatisticTableList/sample/json/kr/1/10/901Y100) 소매판매액지수 | 404Y014 | 48 / 50 |
| 한솔케미칼 014680 | 국가데이터처 [901Y039](https://ecos.bok.or.kr/api/StatisticTableList/sample/json/kr/1/10/901Y039) 광공업 출하량 | 404Y014 | 44 / 53 |
| 에스넷 038680 | 국가데이터처 [901Y038](https://ecos.bok.or.kr/api/StatisticTableList/sample/json/kr/1/10/901Y038) 서비스업생산지수 | 404Y014 | 29 / 38 |

## 1. 금융위 시세와 계산한 배수

- **확인.** [금융위원회 FAQ](https://www.fsc.go.kr/in060501)는 상업 이용에 개별 상세 페이지 조건을 적용한다. [주식시세정보 15094808](https://www.data.go.kr/data/15094808/openapi.do) 2026-12-23 수정본은 한국거래소의 실제 거래가격을 제공하고 수정주가는 제공하지 않는다. “제3자 권리 포함”, “저작권 표시, 동일조건 변경허락”과 공공누리 제1유형이 함께 적혀 있다. [제1유형](https://www.kogl.or.kr/info/licenseType1.do)은 공공저작물 부분의 상업 이용·변형·공유를 허용하고 출처와 가능한 온라인 원문 링크를 요구한다. 별도 제3자 권리의 대상과 동일조건 적용 단위는 이 표시만으로 확정할 수 없다.
- **다른 수신 경로.** [한국거래소 시세 이용계약 안내](https://openapi.krx.co.kr/contents/OPP/DATA/OPPDATA003.jsp)는 개인 단순 참고 외 재배포·프로그램 개발·수익사업 등에 별도 계약을 안내하고 전문투자자의 코스콤 계약 경로를 제시한다. 금융위 경유 과거 시세와 그 산출물에도 같은 계약이 필요한지, 공공데이터 허락이 어느 범위까지 대신하는지는 미확인이다.
- **실제 파일.** 200개사 × 비교 평가법 3개 중 199개사 357개 조합에 배수가 있다. PER 147, PBR 199, 정상화 PER 11이다. 243개 미수록은 다른 평가법의 계산 불가를 뜻하지 않는다. `studies/*.json → peerProfile.methods`에 공통 날짜, 자기·비교기업 배수, 비중이 담긴다. 보고서에 계산한 배수를 보여 주는 경우와 브라우저에 그 입력을 통째로 보내는 경우를 각각 심사한다.
- **초대 전 확인.** 금융위와 거래소 측에 ① 과거 종가의 내부 보관·비표시 계산, ② 종가를 표시하지 않는 개별·혼합 배수 및 예상 한 주 가치의 웹 표시, ③ 공통일·배수·비중이 담긴 JS·JSON 및 저장본 제공, ④ PDF 반출, ⑤ 수익사업·공개 저장소를 나눠 계약 필요 여부와 허용 근거를 확인한다. 동일조건이 자료·계산물·문서·번들 중 어디까지 적용되는지, 필요한 표기와 하위 이용자 조건도 남긴다. 확인 전 원시세·배수 파일 제공은 보류한다. 서버 내부 계산만으로 모든 미결 조건이 해소되지는 않는다.

## 2. ECOS와 KOSIS

[한국은행 ECOS 하단 통계정보이용지침](https://ecos.bok.or.kr/)과 [저작권보호방침 1~4항](https://www.bok.or.kr/portal/main/contents.do?menuNo=200228)을 대조했다. ECOS 경유 사실, 작성자, 표·항목·이용일과 나루의 변환을 밝히고 원통계를 왜곡하지 않는다. 한국은행 홈페이지의 제공대상 공공데이터 밖 정보는 링크 외 사용에 사전 협의·승인 조건이 있다.

| 구분 | 실제 범위 | 초대 전 판단 |
| --- | --- | --- |
| 한국은행 작성 | 선택 533방향, 150개사 | 출처 명시 조건으로 상업 이용·가공·재배포 가능. 가공과 원자료를 구분한다. |
| 타 기관 작성 | 국가데이터처·한국전력공사 363방향, 95개사 | 출처를 밝힌 비상업 이용은 조건부. 상업 이용에는 작성기관 승인 필요. 원표 제공과 파일 재배포까지 허용되는지 확인한다. |
| 작성기관 공란 | 선택 451방향, 167개사. 타 기관과 합집합 191개사 | 151Y001·181Y002·402Y016·404Y014가 방향 산정에 쓰인다. 공통 파일에 501Y086·722Y001도 있다. 표별로 확인 전 보류한다. |
| 공통 파일 추가 범위 | 서울외국환중개 731Y001, 한국거래소 901Y014, OECD 902Y015 등 | 선택 방향에 없어도 파일은 전달될 수 있다. 해당 사용권을 확인하거나 제공 파일에서 제외한다. |

한국은행 공개 `StatisticTableList` 31개 응답을 다시 받아 기존 해시와 모두 대조했다. [404Y014](https://ecos.bok.or.kr/api/StatisticTableList/sample/json/kr/1/10/404Y014)의 ORG_NAME은 여전히 null이다. [한국은행 생산자물가조사 2022년 자료](https://www.data.go.kr/data/15014293/fileData.do?recommendDataYn=Y)는 이용허락 제한 없음으로 표시된다. 이 과거 목록만으로 404Y014의 현재 세부 계열 전체가 같은 대상인지는 확정하지 않았다. 415방향에 쓰이므로 우선 확인한다.

[KOSIS 이용지침](https://kosis.kr/nsistN/kosisUseGuide.do)은 지정 메뉴의 국가승인통계 거시자료에 대해 출처를 밝힌 상업 이용과 재배포를 허용한다. 무가공 유료 판매는 금지하고 국제·북한통계는 비상업 한정 및 재배포 금지, 간행물은 별도 조건이다. 제3자 권리 예외도 확인한다. `data/public-data.js`와 `projection-core.js` 각각에 거래소의 코스피·코스닥 PER·PBR·산업별 투자지표 6표가 있다. 원표 기준 2,166행이다. 표 ID와 행 수는 assets.csv에 있다. 해당 표의 대상 메뉴·승인통계·별도 제한·작성자·인용시점을 확인하거나 두 파일에서 함께 제외한다. ECOS와 금융위 경유 데이터에 이 조건을 그대로 적용하지 않는다. KOSIS에서 직접 다시 받아 대체할 때는 기간·단위·계열·산출값을 재검산한다.

## 3. 공시·로고·글꼴

- **공시.** [OpenDART 약관 제16·19조](https://opendart.fss.or.kr/intro/terms.do)는 API 서비스·프로그램의 저작권과 인증키 등의 제3자 사용 금지를 명시한다. [공시서류 원본파일](https://www.data.go.kr/data/15060602/openapi.do), [재무제표 원본 XBRL](https://www.data.go.kr/data/15060624/openapi.do), [주요 재무지표](https://www.data.go.kr/data/15139006/openapi.do), [배당](https://www.data.go.kr/data/15060607/openapi.do)의 포털 표시가 모두 이용허락범위 제한 없음임을 확인했다. [실제 수집 코드](../monthly/dart_collector.py#L42)의 [전체 재무제표](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS003&apiId=2019020), [주식 총수](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS002&apiId=2020002), [공시 원본](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019003)을 구별한다. 앞 두 경로의 개별 허락 표시는 미확인이다. 제출회사·기간·연결 범위·접수번호·정정·표 위치를 붙인 수치와 자체 계산을 구분하고, 첨부 이미지·재인용 도표·제3자 자료의 권리는 별도 확인한다.
- **범위가 달라진 근거.** 일진파워의 기준 연간 공시 외에 [분기보고서 20261112000046](https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261112000046)와 [KIND의 해당 보고서](https://kind.krx.co.kr/external/2026/11/12/000184/20261112000283/11013.htm)를 구별했다. 이번에 원문이 열린 경로는 KIND다. DART 뷰어 링크는 직접 재확인하지 못했다. [NAVER 실적자료 2~3쪽](https://www.navercorp.com/api/article/read/5424bdee-8b0f-4f03-b38f-a308a9381eb9/3Q26_Naver_Earnings_KOR_vF.pdf#page=3)은 외부 감사인의 검토를 마치기 전 잠정 실적이라는 주의사항을 둔다. 해당 IR과 KIND, 증권사·언론·협회 자료의 재배포 권한은 미확인이다. 외부 제공 전 서지·핵심 사실과 문장·표·그래프 복제를 나눠 점검한다.
- **기업 로고.** [초대 설정](../../landing/lib/logo.ts#L4)은 로고를 끈다. 첫 글자와 회사명을 유지하고 최종 빌드에서도 외부 요청이 없는지 확인한다. [Logo.dev 링크 규칙](https://www.logo.dev/docs/platform/attribution)은 단체 운영, 수익화 예정, 출시 전 스타트업도 상업 프로젝트로 본다. 무료 Community라면 누구나 로그인 없이 열 수 있는 운영 페이지에 보이는 링크가 필요하다. [요금 안내](https://www.logo.dev/pricing)는 API 반환물 직접 보관과 Logo CDN 이미지 직접 로드를 구분한다. CDN 이미지는 복제·프록시하지 않는다. [약관](https://www.logo.dev/legal/terms)상 제3자 권리도 준수해야 한다. 유료 플랜의 링크 면제는 각 회사 상표·PDF 삽입 허가와 별개다.
- **글꼴.** [OFL 1.1](https://openfontlicense.org/open-font-license-official-text/)과 [FAQ](https://openfontlicense.org/ofl-faq/)에 따라 웹용 파일·PDF 생성용 글꼴 묶음의 저작권 고지, 라이선스, 개명 및 예약명을 확인한다. 완성 PDF 자체에 같은 라이선스를 부과할 필요는 없다. 이전 출력본의 IBM Plex Sans KR WOFF2 376개에 저작권과 OFL 주소가 있고 Finote Notes Regular 내부에는 해당 필드가 없다. 별도 report-fonts.json 고지와 실제 원판을 대조한다. 내부 필드만으로 위반을 단정하지 않는다.

## 4. 그 밖의 실제 근거

아래 방향 수는 선택된 자료에 대한 중복 포함 집계다. 원장에 있는 모든 발표 자료의 개별 허가나 다운로드 링크를 재검증한 것은 아니다.

| 범위 | 공식 조건과 미결 사항 |
| --- | --- |
| 미국 직접 통계와 공시 | [연준 이사회](https://www.federalreserve.gov/disclaimer.htm) 81방향, [BLS](https://www.bls.gov/bls/linksite.htm) 31방향의 기관 자체 자료는 별도 표시가 없으면 공개 영역이다. 요청에 따라 출처를 적고 로고·사진·제3자 예외를 제외한다. [SEC EDGAR](https://www.sec.gov/about/webmaster-frequently-asked-questions) 5방향은 공개 제출물 재이용 안내를 확인했다. |
| FRED 47방향 | OECD 한국 물가 [전체](https://fred.stlouisfed.org/series/KORCPALTT01IXNBM)·[식품](https://fred.stlouisfed.org/series/KORCP010000IXNBM)·[여가](https://fred.stlouisfed.org/series/KORCP090000IXNBM)·[숙박·외식](https://fred.stlouisfed.org/series/KORCP110000IXNBM) 모두 저작권과 인용 의무가 있다. [FRED 조건 II~IV](https://fred.stlouisfed.org/legal/terms/)은 출처를 밝힌 사내 상업 이용과 고객 보고서 표시 등을 허용하나 제3자 독점 자료의 상업 재배포에는 명시적 서면 허락을 요구한다. 소프트웨어 개발·훈련 관련 금지 문구와 API 추가 조건을 함께 확인하기 전 해당 경유 자료의 앱·파일 제공 보류. |
| OECD 직접 4방향과 세계은행 22방향 | [OECD 제3절](https://www.oecd.org/en/about/terms-conditions.html)은 개별 제한·제3자 예외를 제외하고 상업 가공과 배포를 허용한다. 지정 인용 또는 연도·DB·출처·DOI/URL·조회일을 붙인다. 세계은행의 [이동통신](https://data.worldbank.org/indicator/IT.CEL.SETS)·[광대역](https://data.worldbank.org/indicator/IT.NET.BBND)·[여객](https://data.worldbank.org/indicator/IS.AIR.PSGR)·[화물](https://data.worldbank.org/indicator/IS.AIR.GOOD.MT.K1)·[항만](https://data.worldbank.org/indicator/IS.SHP.GOOD.TU)은 CC BY 4.0이다. [추가 조건](https://www.worldbank.org/ext/en/legal/terms-conditions/datasets)에 따라 세계은행·WDI·각 원제공자와 가공 사실을 표시한다. 두 기관 모두 재허락 시 출처 의무를 하위 이용자에게 전달한다. |
| 유럽·기후·전력 | [Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice) 6방향은 출처와 변형·면책을 밝히고 역외 국가 및 제3자 예외를 확인한다. [EU](https://commission.europa.eu/legal-notice_en) 4방향은 소유 자료의 기본 CC BY 4.0을 공동경매 플랫폼 자료에 확대하지 않는다. [NASA POWER](https://power.larc.nasa.gov/docs/referencing/) 2방향은 버전·조회일을 남긴다. [Ecosystem Marketplace](https://www.ecosystemmarketplace.com/publications/2025-state-of-the-voluntary-carbon-market-sovcm/) 4방향의 도표 수치 배열과 [한국전력통계 재인용](https://tips.energy.or.kr/statistics/statistics_view0703.do) 2방향의 판매단가 판본별 배포 허락은 미확인이다. |
| 과거 파일·별도 원장 | [StockAnalysis 조건](https://stockanalysis.com/terms-of-use/)에 개인 수동 사용과 자동 접근·경쟁 제품 제한이 있다. 기존 주식 수 3건은 활성본에서 공시로 교체됐지만 이전 버전의 studies 11개 파일에 이 도메인이 남아 있다. 과거 파일은 분리한다. [미국 업종표](https://pages.stern.nyu.edu/adamodar/New_Home_Page/datafile/pedata.html)와 tools/q4stats/special.py 도표 배열은 원자료 재배포 권리를 확인하거나 외부 제공 범위에서 제외한다. |

## 5. 재현과 초대 전 조치

1. 저장소 루트에서 `python3 -B tools/q537/rights.py`를 실행한다. `/workspace/outputs/q532/rights/current`의 대장과 `q532/invite/out/engine/studies`의 과거 파일, 이번에 다시 조회한 `q537/rights/ecos.json`을 사용한다. [이전 검토](../q528/README.md)는 과거 버전의 기록으로 보존한다.
2. `/workspace/outputs/q537/rights/current`의 summary.json에서 200개사, 838문항, 1,676방향을 확인한다. 한독 002390-Q05의 BLS 2방향과 티사이언티픽 종전 FRED 2방향을 빼고 새 수리 요금 2방향을 넣었다. issuers.csv는 현재 파일 해시, questions.csv는 금액 근거, directions.csv는 선택 방향, stored.csv는 대체 설정 포함 출처, sources.csv는 ECOS 작성기관과 응답 해시, peers.csv는 월말 수, assets.csv는 동봉 범위다. 실제 근거와 연결된 원장·해시를 내부 확인용으로 보관한다. 파생 배수값과 원시 시계열은 대장에 싣지 않는다.
3. [기준 버전의 경로 검사](../q523/beta.py#L87)는 허용된 회사·버전의 studies만 열어도 공통 스크립트까지 걸러 주지 않는다. 공개 대상에서 구버전과 쓸 필요가 없는 자료를 물리적으로 분리하고 공통 번들, 별도 정적 파일, 이전 주소, 캐시, 저장본, PDF를 모두 검증한다. 접근 제어가 실제로 적용되는 서버와 내려받은 파일을 따로 대조한다. 기존 사용자 기록은 보존한다.
4. 초대 전에 제공 주체와 영리성, 웹 표시·파일·PDF별 허용 근거, 의무 문구·출처 링크, 대상 파일 해시, 확인자와 재검토일을 기록한다. 미확인 자료가 필수인 경로는 보류한다. 허용된 대체 자료를 확보하면 기준일과 산식, 동일 입력의 전후 결과 및 보고서를 검증한다. 이용조건이나 파일이 바뀌면 해당 제공을 중지하고 영향 범위를 다시 확인한다. 이미 내려받은 파일의 원격 회수를 보장하지 않는다.

### 최종 개인 미리보기 대조

Q5.37 개인 미리보기의 WOFF2 376개는 설문 기능을 켠 검사본과 파일별로 일치했다. IBM Plex Sans KR 188개, SemiBold 94개, Medium 94개에서 저작권 고지와 OFL 주소를 읽었다. `report-fonts.json`의 고지 전문과 본문 글꼴은 각각 저장소의 `dist/report-assets/FONT-LICENSE.txt`, `finote-notes.zfont`와 바이트가 일치했다. 전자는 Noto Sans CJK KR 등을 가공하고 이름을 바꾼 사실과 OFL 조건을 담고 있다. 상류 원판부터의 가공 이력 전부를 재현하지 않았다. 이 검사는 배수나 다른 통계의 사용권을 부여하지 않는다.
