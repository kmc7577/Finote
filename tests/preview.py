from playwright.sync_api import sync_playwright
import json, os
from urllib.parse import urlparse
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
 p=b.new_page(has_touch=True,viewport={'width':820,'height':1180})
 p.set_default_timeout(2500)
 errs=[]
 p.on("pageerror",lambda e:errs.append(str(e)))
 url=os.environ.get("FINOTE_PREVIEW","http://127.0.0.1:3000/")
 if urlparse(url).hostname not in ['127.0.0.1','localhost']:
  raise ValueError('Local test server only')
 def click(t):p.get_by_role('button',name=t,exact=True).tap()
 def field(t):return p.get_by_role('textbox',name=t,exact=True)
 def expect(t):p.get_by_text(t,exact=True).filter(visible=True).first.wait_for()
 print('preview',p.goto(url).status)
 try:
  for w in [320,390,820,1180]:
   p.set_viewport_size({'width':w,'height':900})
   for title in ['실적','가정','리포트','배우기']:
    click(title)
    assert p.evaluate('document.documentElement.scrollWidth')<=w,(title,w)
  click('가정')
  click('매출·이익률')
  expect('16,500원')
  field('예상 순이익률 · %').fill('12')
  expect('19,800원')
  field('가정 문장').fill('예상 EPS 8천원, PER 12배')
  click('입력 해석 확인')
  expect('19,800원')
  click('확인한 값 적용')
  expect('96,000원')
  click('리포트')
  field('분석 노트').fill('검증')
  click('가정과 노트 저장')
  expect('가정과 노트를 저장했어요')
  click('백업 문구 만들기')
  raw=field('백업 문구').input_value()
  assert json.loads(raw)['draft']['note']=='검증'
  field('분석 노트').fill('수정')
  click('복원 내용 확인')
  click('초안으로 불러오기')
  assert field('분석 노트').input_value()=='검증'
  p.reload()
  click('리포트')
  assert field('분석 노트').input_value()=='검증'
  click('가정')
  field('적용 PER · 배').fill('9')
  click('리포트')
  expect('작성 시점과 가정이 달라졌어요. 기존 글을 다시 확인해 주세요.')
  click('배우기')
  click('심화 14개')
  click('이론 배수')
  click('실적')
  click('모래물류')
  expect('흑자 전환 · +30억 원')
  print('mobile OK')
 except Exception: raise
 p.set_viewport_size({'width':820,'height':1180})
 p.evaluate("""()=>{localStorage.setItem('finote-intro-v1','1');localStorage.setItem('finote-db-v1',JSON.stringify({custom:[],notes:{},current:'ss',reports:{ss:{hypothesis:'legacy'}}}))}""")
 print('web',p.goto(url+'web/').status)
 def action(name):p.locator('[data-action="'+name+'"]').first.click()
 try:
  action('lessonList')
  action('readLesson')
  action('close')
  assert p.evaluate("state.reports.ss.hypothesis")=='legacy'
  p.evaluate("navigate(2)")
  p.locator('#sentence').fill('예상 EPS 8천원, PER 12배')
  p.locator('#sentence').press('Enter')
  p.locator('#sentence').fill('예상 EPS 7천원')
  assert p.locator('[data-action=applysentence]').count()==0
  p.locator('#sentence').fill('예상 EPS 8천원, PER 12배')
  p.locator('#sentence').press('Enter')
  action('applysentence')
  assert p.evaluate('state.scenarios.ss.pe')==12
  action('backup')
  with p.expect_download() as dl:action('download')
  data=json.load(open(dl.value.path()))
  assert data['version']==2 and data['reports']['ss']['hypothesis']=='legacy'
  p.evaluate("restoreText(JSON.stringify({version:1,custom:[],notes:{}}))")
  action('confirm')
  assert p.evaluate('Object.keys(state.reports).length')==0
  action('backup')
  p.evaluate('obj=>restoreText(JSON.stringify(obj))',data)
  action('confirm')
  p.reload()
  assert p.evaluate('state.reports.ss.hypothesis')=='legacy'
  action('backup')
  p.evaluate("restoreText(JSON.stringify({version:2,custom:[],notes:{},reports:{ss:'bad'}}))")
  assert p.locator('[data-action=confirm]').count()==0
  p.evaluate("Storage.prototype.setItem=()=>{throw Error('quota')};restoreText(JSON.stringify({version:1,custom:[],notes:{}}))")
  action('confirm')
  assert p.evaluate('state.reports.ss.hypothesis')=='legacy'
  print('web OK')
 except Exception: raise
 assert not errs, errs
 b.close()
