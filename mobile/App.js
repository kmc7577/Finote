import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import storage from './storage';
const {
  firms,
  engine,
  summary,
  scenario,
  defaults,
  readDraft,
  preview,
  encode,
  decode,
  stamp,
} = require('./model.cjs');
const lessons = require('../dist/shared/lessons.js');
const ink = '#102b3d',
  teal = '#007468',
  muted = '#4c6574',
  line = '#d9e5e7';
const fmt = (n) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const sign = (n) => (n > 0 ? '+' : '') + fmt(n);
const T = ({ children, style }) => <Text style={[s.body, style]}>{children}</Text>;
function Button({ children, onPress, active = false, primary = false, disabled = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled, selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        active && s.active,
        primary && s.primary,
        { opacity: disabled ? 0.45 : pressed ? 0.72 : 1 },
      ]}
    >
      <T style={{ fontSize: 14, color: primary || active ? 'white' : ink, fontWeight: '600' }}>
        {children}
      </T>
    </Pressable>
  );
}
function Input({ label, text, onChange, number = false, placeholder = '', multi = false }) {
  return (
    <View style={{ gap: 5 }}>
      <T style={s.caption}>{label}</T>
      <TextInput
        accessibilityLabel={label}
        value={text}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={muted}
        multiline={multi}
        style={[s.input, multi && { minHeight: 88, textAlignVertical: 'top' }]}
        keyboardType={number ? 'decimal-pad' : 'default'}
      />
    </View>
  );
}
function Card({ title, children }) {
  return (
    <View style={s.card}>
      <T style={s.heading}>{title}</T>
      {children}
    </View>
  );
}
function Chart({ firm: f }) {
  const [metric, select] = useState(1);
  const { label, change, rate, sales, margin } = summary(f);
  const scale = 104 / Math.max(...f.rows.map((r) => Math.abs(r[metric])));
  const below = f.rows.some((r) => r[metric] < 0);
  return (
    <Card title="연간 실적">
      <View style={s.row}>
        {['매출액', '영업이익'].map((k, i) => (
          <Pressable
            accessibilityRole="button"
            key={k}
            style={[s.metric, metric === i + 1 && s.selected]}
            onPress={() => select(i + 1)}
          >
            <T style={s.caption}>{k} · 억 원</T>
            <T style={s.big}>{fmt(f.rows.at(-1)[i + 1])}</T>
          </Pressable>
        ))}
      </View>
      <View style={s.row}>
        {f.rows.map((r) => {
          const n = r[metric],
            bar = (
              <View
                style={{
                  width: '64%',
                  height: Math.abs(n) * scale,
                  backgroundColor: n < 0 ? '#d37354' : r[0] === 2025 ? teal : '#9ecdc6',
                  borderRadius: 4,
                }}
              />
            );
          return (
            <View key={r[0]} style={{ flex: 1, alignItems: 'center' }}>
              <View style={s.bar}>
                {n >= 0 && (
                  <>
                    <T style={s.num}>{fmt(n)}</T>
                    {bar}
                  </>
                )}
              </View>
              {below && (
                <View style={{ height: 60, width: '100%', alignItems: 'center' }}>
                  {n < 0 && (
                    <>
                      {bar}
                      <T style={s.num}>{n}</T>
                    </>
                  )}
                </View>
              )}
              <T style={s.caption}>{r[0]}</T>
            </View>
          );
        })}
      </View>
      <View style={s.divider} />
      <T style={s.heading}>
        {label} · {sign(change)}억 원
      </T>
      <T style={s.caption}>2024 → 2025년 / 영업이익률 {fmt(rate)}%</T>
      {[
        ['매출 변화 효과', sales],
        ['이익률 변화 효과', margin],
      ].map(([k, n]) => (
        <View key={k} style={s.row}>
          <T>{k}</T>
          <T style={{ fontWeight: '700', color: n < 0 ? '#ac472b' : teal }}>{sign(n)}억 원</T>
        </View>
      ))}
      <T style={s.caption}>
        매출 변화에 작년 이익률을 적용하고, 나머지 차이는 이익률 효과에 포함했어요.
      </T>
    </Card>
  );
}
function Comparison({ firm }) {
  const [a, b] = firm.rows.slice(-2),
    delta = engine.margin(b) - engine.margin(a);
  return (
    <Card title="이익률을 세 방향으로 보기">
      <T>
        내 기업 · {fmt(engine.margin(a))}% → {fmt(engine.margin(b))}% ({sign(delta)}%p)
      </T>
      <T style={s.caption}>이 기업의 검증된 비교군이 없어 실제 업종 비교는 보류합니다.</T>
      <View style={s.soft}>
        <T style={s.kicker}>독립 연습 예시 / 가상 수치</T>
        <T>
          한 기업이 8%에서 12%로, 동종 기업 중앙값이 5%에서 9%로 올랐어요. 두 해 모두 격차는
          3%p예요.
        </T>
        <T>다른 업종의 변화폭 중앙값은 +1%p였어요. 이 업종의 상승폭은 그보다 3%p 더 컸어요.</T>
        <T style={s.em}>업황이 나빠져도 12%를 지킬 수 있을까요?</T>
      </View>
    </Card>
  );
}
const inputNames = {
  direct: '예상 EPS · 원',
  pe: '적용 PER · 배',
  sales: '매출 성장률 · %',
  margin: '예상 순이익률 · %',
  g: 'EPS 성장률 · %',
  quote: '비교 주가 · 원',
};
function Evaluate({ f, d, change, result, model }) {
  const [sentence, write] = useState(''),
    [check, show] = useState(null);
  const input = (k) => (
    <Input
      key={k}
      label={inputNames[k]}
      number={!['sales', 'g'].includes(k)}
      text={d[k === 'direct' ? 'eps' : k]}
      onChange={(v) => change({ [k === 'direct' ? 'eps' : k]: v })}
    />
  );
  const method = engine.recommend(f, model || engine.newEstimate(f)).first[0];
  const normalized = engine.normalizedEps(f, f.eps);
  const alt =
    !result.error && d.mode === 'sales' ? engine.projection(f, { ...model, margin: 10 }) : null;
  const proposed = check?.source === d ? check : null;
  function interpret() {
    try {
      show({ ...preview(f, d, sentence), source: d });
    } catch (e) {
      show({ error: e.message, source: d });
    }
  }
  return (
    <>
      <Card title="내 가정으로 계산하기">
        <View style={s.wrap}>
          {[
            ['direct', '예상 EPS'],
            ['growth', 'EPS 성장'],
            ['sales', '매출·이익률'],
          ].map(([mode, title]) => (
            <Button key={mode} active={mode === d.mode} onPress={() => change({ mode })}>
              {title}
            </Button>
          ))}
        </View>
        {d.mode !== 'direct' && (
          <T style={s.caption}>
            2025년 기준 EPS {fmt(f.eps)}원
            {d.mode === 'sales' ? ' · 주식 수가 같다고 가정해요.' : ''}
          </T>
        )}
        {d.mode === 'sales' ? (
          <>
            {input('sales')}
            {input('margin')}
          </>
        ) : (
          input(d.mode === 'growth' ? 'g' : 'direct')
        )}
        {input('pe')}
        {input('quote')}
        <View style={s.soft}>
          <T style={s.kicker}>2026년 가정 주가</T>
          {result.error ? (
            <T style={s.error}>{result.error}</T>
          ) : (
            <>
              <T style={s.price}>{fmt(result.p)}원</T>
              <T>
                예상 EPS {fmt(result.projected)}원 × PER {fmt(model.pe)}배
              </T>
              {result.net != null && (
                <T>
                  예상 매출 {fmt(result.rev)}억 · 순이익 {fmt(result.net)}억
                </T>
              )}
              {result.delta != null && <T>비교 주가 대비 {sign(result.delta)}%</T>}
              {alt?.p != null && (
                <T style={s.caption}>
                  순이익률만 10%로 바꾸면 {fmt(alt.p)}원 (현재 가정 대비 {sign(alt.p - result.p)}원)
                </T>
              )}
            </>
          )}
        </View>
        <T style={s.caption}>금액은 숫자로 입력하세요. 비교 주가는 비워도 됩니다.</T>
        <Input
          label="가상 선행 PER 비교군 · 쉼표로 구분"
          text={d.peers}
          placeholder="10, 12, 80"
          onChange={(peers) => change({ peers })}
        />
        {model?.own && (
          <Button onPress={() => change({ pe: String(model.own.pe) })}>
            중앙값 {fmt(model.own.pe)}배 적용 · {model.own.excluded}개 제외
          </Button>
        )}
      </Card>
      <Card title="문장으로 가정 바꾸기">
        <Input
          label="가정 문장"
          text={sentence}
          onChange={(t) => {
            write(t);
            show(null);
          }}
          placeholder="예상 EPS 8천원, PER 12배"
        />
        <Button onPress={interpret}>입력 해석 확인</Button>
        {proposed &&
          (proposed.error ? (
            <T style={s.error}>{proposed.error}</T>
          ) : (
            <View style={s.soft}>
              {proposed.items.map((it) => (
                <T key={it.k}>
                  {inputNames[it.k]} → {it.v}
                </T>
              ))}
              <T style={s.em}>가정 주가 {fmt(proposed.price)}원</T>
              <Button
                primary
                onPress={() => {
                  change(proposed.patch);
                  show(null);
                  write('');
                }}
              >
                확인한 값 적용
              </Button>
            </View>
          ))}
      </Card>
      {method && (
        <Card title={'추천 평가법 · ' + method.name}>
          <T>{method.why}</T>
          {method.name === '정상화 이익 PER' && (
            <T style={s.caption}>
              {normalized
                ? normalized.n +
                  '년 평균 순이익 기준 EPS는 ' +
                  fmt(normalized.eps) +
                  '원입니다. 주식 수가 같다는 가정이며 자동 적용하지 않아요.'
                : '평균 이익이 양수가 아니어서 계산을 보류해요.'}
            </T>
          )}
        </Card>
      )}
    </>
  );
}
function Guide() {
  const [open, pick] = useState(6),
    [group, set] = useState(1);
  const card = lessons[open];
  return (
    <Card title="밸류에이션 배우기">
      <T style={s.caption}>
        이 카드의 숫자는 가상 A사 등 학습용 사례입니다. 선택한 기업의 가정은 바뀌지 않아요.
      </T>
      <View style={s.wrap}>
        {['기본 개념', '평가법 4개', '심화 14개'].map((name, i) => (
          <Button
            key={name}
            active={group === i}
            onPress={() => {
              set(i);
              pick([0, 6, 10][i]);
            }}
          >
            {name}
          </Button>
        ))}
      </View>
      <View style={s.wrap}>
        {lessons.map(
          (x, i) =>
            (i < 6 ? 0 : i < 10 ? 1 : 2) === group && (
              <Button key={x.title} active={i === open} onPress={() => pick(i)}>
                {x.title}
              </Button>
            ),
        )}
      </View>
      <T style={s.heading}>{card.title}</T>
      {card.lines.map((v, i) => (
        <T key={i} style={i === 0 ? s.em : null}>
          {v}
        </T>
      ))}
    </Card>
  );
}
function Record({ f, d, change, result }) {
  const [box, setBox] = useState(''),
    [incoming, setIncoming] = useState(null),
    [error, warn] = useState('');
  function read() {
    try {
      setIncoming(decode(f, box));
      warn('');
    } catch {
      warn('이 기업에서 만든 모바일 백업인지 확인하세요.');
    }
  }
  return (
    <>
      <Card title="내 리포트">
        <T style={s.kicker}>가상 실적 / {f.name} · 2025</T>
        <T>
          매출 {fmt(f.rows.at(-1)[1])}억 원 · 영업이익률 {fmt(summary(f).rate)}%
        </T>
        <T style={s.em}>
          {result.error
            ? '가정을 확인해 주세요.'
            : '내 가정 · EPS ' +
              fmt(result.projected) +
              '원 × PER ' +
              d.pe +
              '배 → ' +
              fmt(result.p) +
              '원'}
        </T>
        {d.stamp && d.stamp !== stamp(d) && (
          <View style={s.soft}>
            <T>작성 시점과 가정이 달라졌어요. 기존 글을 다시 확인해 주세요.</T>
            <Button onPress={() => change({ stamp: stamp(d) })}>현재 가정으로 재확인</Button>
          </View>
        )}
        {[
          ['question', '핵심 질문', '이익률이 유지될까?'],
          ['note', '분석 노트', '내 가설과 근거'],
          ['counter', '반대 근거', '생각을 바꿀 조건'],
          ['todo', '다음에 확인할 점', '확인할 공시와 지표'],
        ].map(([k, label, placeholder]) => (
          <Input
            key={k}
            label={label}
            text={d[k]}
            multi
            placeholder={placeholder}
            onChange={(v) => change({ [k]: v, stamp: d.stamp || stamp(d) })}
          />
        ))}
        <T selectable style={s.caption}>
          {[
            f.name + ' · 가상 기업',
            d.question,
            result.p ? '가정 주가 ' + fmt(result.p) + '원' : '계산 보류',
            d.note,
            d.counter,
            d.todo,
          ]
            .filter(Boolean)
            .join('\n')}
        </T>
      </Card>
      <Card title="기업별 백업과 복원">
        <T style={s.caption}>
          모바일 체험판 전용입니다. 현재 기업의 백업 문구를 복사해 안전한 곳에 보관하세요. 웹 버전
          파일과 호환되지 않습니다.
        </T>
        <Button
          onPress={() => {
            setBox(encode(f, d));
            setIncoming(null);
            warn('');
          }}
        >
          백업 문구 만들기
        </Button>
        <Input
          label="백업 문구"
          multi
          text={box}
          onChange={(v) => {
            setBox(v);
            setIncoming(null);
            warn('');
          }}
        />
        <Button onPress={read}>복원 내용 확인</Button>
        {!!error && <T style={s.error}>{error}</T>}
        {incoming && (
          <View style={s.soft}>
            <T>
              {f.name} · {incoming.note.slice(0, 60) || '빈 노트'}
            </T>
            <T>현재 초안을 교체합니다. 저장 버튼을 누르기 전에는 저장본이 유지돼요.</T>
            <Button
              onPress={() => {
                change(incoming);
                setIncoming(null);
                setBox('');
              }}
            >
              초안으로 불러오기
            </Button>
          </View>
        )}
      </Card>
    </>
  );
}
const tabs = ['실적', '가정', '리포트', '배우기'];
function Workspace({ f, wide, tab, go }) {
  const key = 'draft-' + f.name;
  const [d, set] = useState(null),
    [msg, tell] = useState('불러오는 중'),
    [busy, lock] = useState(false);
  useEffect(() => {
    storage
      .getItem(key)
      .then((raw) => {
        set(raw === null ? defaults(f) : readDraft(f, JSON.parse(raw)));
        tell(raw ? '저장한 기록을 불러왔어요' : '이 기기에만 저장됩니다');
      })
      .catch(() => tell('기록을 읽지 못했어요. 기존 저장본은 유지됩니다.'));
  }, [key]);
  if (!d) return <T>{msg}</T>;
  function change(patch) {
    set({ ...d, ...patch });
    tell('저장 전 · 앱을 닫기 전에 저장하세요');
  }
  async function save() {
    lock(true);
    try {
      await storage.setItem(key, JSON.stringify(d));
      tell('가정과 노트를 저장했어요');
    } catch {
      tell('저장 실패 · 리포트에서 백업 문구를 복사해 주세요.');
    } finally {
      lock(false);
    }
  }
  let result, model;
  try {
    model = scenario(f, d);
    result = engine.projection(f, model);
  } catch (e) {
    result = { error: e.message };
  }
  const props = { f, d, change, model, result };
  const chart = <Chart firm={f} />;
  return (
    <View style={{ gap: 16 }} pointerEvents={busy ? 'none' : 'auto'}>
      <View style={{ gap: 16, flexDirection: wide ? 'row' : 'column' }}>
        {wide && <View style={s.col}>{chart}</View>}
        <View style={s.col}>
          {tab === 0 && (
            <>
              {!wide && chart}
              <Comparison firm={f} />
              <Button primary onPress={() => go(1)}>
                내 가정으로 계산하기 →
              </Button>
            </>
          )}
          {tab === 1 && (
            <>
              <Evaluate {...props} />
              <Button onPress={() => go(2)}>내 리포트 열기</Button>
            </>
          )}
          {tab === 2 && <Record {...props} />}
          {tab === 3 && <Guide />}
          {(tab === 1 || tab === 2) && (
            <>
              <Button primary disabled={busy || !!result.error} onPress={save}>
                가정과 노트 저장
              </Button>
              <T style={s.caption}>{result.error ? '가정 입력을 확인한 후 저장하세요.' : msg}</T>
            </>
          )}
        </View>
      </View>
    </View>
  );
}
export default function App() {
  const [firm, pick] = useState(firms[2]),
    [tab, select] = useState(0);
  const scroll = React.useRef(null);
  const wide = useWindowDimensions().width >= 760;
  function go(i) {
    select(i);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#f0f5f6' }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.nav}>
            <View style={s.row}>
              <T style={s.logo}>
                Finote<Text style={{ color: teal }}>.</Text>
              </T>
              <T style={s.caption}>가상 기업 체험판</T>
            </View>
            <View style={s.row}>
              {tabs.map((label, i) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: tab === i }}
                  onPress={() => go(i)}
                  style={[s.tab, tab === i && { borderBottomColor: teal }]}
                >
                  <T style={{ fontWeight: '700', color: tab === i ? teal : muted }}>{label}</T>
                </Pressable>
              ))}
            </View>
          </View>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.page}
          >
            <View style={s.wrap}>
              {[firms[2], firms[0], firms[1]].map((f) => (
                <Button key={f.name} active={f === firm} onPress={() => pick(f)}>
                  {f.name}
                </Button>
              ))}
            </View>
            {firms.map((f) => (
              <View key={f.name} style={firm === f ? null : { display: 'none' }}>
                <Workspace f={f} wide={wide} tab={tab} go={go} />
              </View>
            ))}
            <T style={s.caption}>
              학습용 가상 데이터입니다. 기업별로 기기에 저장되며 실제 종목의 투자 권유가 아닙니다.
            </T>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  nav: {
    maxWidth: 1040,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 8,
  },
  page: {
    maxWidth: 1040,
    width: '100%',
    alignSelf: 'center',
    padding: 14,
    paddingBottom: 64,
    gap: 16,
  },
  col: { flexGrow: 1, flexBasis: 'auto', flexShrink: 1, width: '100%', minWidth: 0, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 3,
    borderBottomColor: line,
  },
  logo: { fontSize: 29, lineHeight: 36, fontWeight: '900', letterSpacing: -1.2 },
  card: { backgroundColor: 'white', padding: 18, borderRadius: 22, gap: 14 },
  metric: { flex: 1, padding: 12, borderWidth: 1, borderColor: line, borderRadius: 14 },
  selected: { backgroundColor: '#ebf9f5', borderColor: teal },
  bar: {
    height: 140,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    borderColor: line,
  },
  num: { fontSize: 12, fontWeight: '600', marginVertical: 4 },
  divider: { height: 1, backgroundColor: line },
  soft: { backgroundColor: '#e5f6f1', borderRadius: 14, padding: 15, gap: 9 },
  button: {
    paddingHorizontal: 12,
    minHeight: 44,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dfeaec',
    borderRadius: 14,
    maxWidth: '100%',
  },
  primary: { backgroundColor: teal },
  active: { backgroundColor: ink },
  body: { color: ink, fontSize: 15, lineHeight: 23 },
  caption: { color: muted, fontSize: 13, lineHeight: 19 },
  kicker: { color: teal, fontSize: 13, fontWeight: '700' },
  heading: { fontSize: 19, lineHeight: 26, fontWeight: '700' },
  em: { fontWeight: '700', color: teal },
  big: { fontSize: 23, lineHeight: 31, fontWeight: '700' },
  price: { fontSize: 29, lineHeight: 36, fontWeight: '800', color: teal },
  input: {
    padding: 12,
    fontSize: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: line,
    color: ink,
    backgroundColor: 'white',
  },
  error: { color: '#9c3622' },
});
