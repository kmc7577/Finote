import React, {useState, useEffect} from 'react';
import {View, Text, TextInput, Pressable, ScrollView, StyleSheet, useWindowDimensions, KeyboardAvoidingView, Platform} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import storage from './storage';
const {firms,summary,value} = require('./model.cjs');
const ink='#122739', teal='#08796f', muted='#546979', line='#dce6e9';
const fmt = n => n.toLocaleString('ko-KR',{maximumFractionDigits:1});
const signed = n => (n>0?'+':'')+fmt(n);
const T=({children,style})=><Text style={[s.text,style]}>{children}</Text>;

function Notebook({firm}) {
  const key='draft-'+firm.name;
  const [draft,set]=useState(null);
  const [msg,status]=useState('불러오는 중');
  useEffect(()=>{
    storage.getItem(key).then(raw=>{
      set(raw ? JSON.parse(raw) : {eps:firm.eps,pe:firm.pe,note:''});
      status(raw?'저장한 기록을 불러왔어요':'이 기기에만 저장됩니다');
    }).catch(()=>status('기록을 읽지 못했어요. 다시 열어 주세요.'));
  },[key]);
  const [busy,lock]=useState(false);
  if(!draft) return <T>{msg}</T>;
  const change=k=>text=>{set({...draft,[k]:text});status('저장 전')};
  const price=value(draft.eps,draft.pe);
  async function save(){
    lock(true);
    try {await storage.setItem(key,JSON.stringify(draft)); status('가정과 노트를 저장했어요');}
    catch {status('저장하지 못했어요. 기기 공간을 확인해 주세요.');}
    finally {lock(false);}
  }
  return <View style={s.card}>
    <T style={s.title}>내 가정으로 계산하기</T>
    <View style={s.row}>
      {[['eps','예상 EPS · 원'],['pe','적용 PER · 배']].map(([k,label])=>
        <View style={s.flex} key={k}><T style={s.small}>{label}</T>
          <TextInput accessibilityLabel={label} editable={!busy} style={s.field} keyboardType="decimal-pad" value={draft[k]} onChangeText={change(k)}/>
        </View>)}
    </View>
    <View style={s.result}><T style={s.small}>가정 주가</T>
      {price ? <T style={s.price}>{fmt(price)}원</T> : <T style={{color:'#9b3321'}}>숫자와 소수점만 입력해 주세요. EPS는 양수, PER은 0 초과 500 이하, 주가는 1원 이상이어야 해요.</T>}
    </View>
    <T style={s.title}>분석 노트</T>
    <TextInput accessibilityLabel="분석 노트" multiline editable={!busy} style={[s.field,{minHeight:106,fontSize:16,fontWeight:'400',textAlignVertical:'top'}]} value={draft.note} placeholder="이익률이 바뀐 이유는 무엇일까?" placeholderTextColor={muted} onChangeText={change('note')}/>
    <Pressable accessibilityRole="button" disabled={busy||!price} onPress={save} style={[s.save,{opacity:(busy || !price) ? 0.5 : 1}]}><T style={s.white}>가정과 노트 저장</T></Pressable>
    <T style={[s.small,{textAlign:'center'}]}>{msg}</T>
  </View>
}

function Report({firm}) {
  const [metric,choose]=useState('revenue');
  const {change,sales,margin,rate}=summary(firm);
  const series=firm[metric];
  const scale=108/Math.max(...series.map(Math.abs));
  return <View style={s.card}>
    <View style={s.row}><T style={s.title}>연간 실적</T><T style={s.small}>단위 억 원</T></View>
    <View style={s.row}>
      {[['revenue','매출액'],['profit','영업이익']].map(([k,label])=>
        <Pressable key={k} accessibilityRole="button" accessibilityState={{selected:metric===k}} style={[s.flex,s.metric,metric===k&&s.active]} onPress={()=>choose(k)}>
          <T style={s.small}>{label}</T><T style={s.big}>{fmt(firm[k][4])}</T>
        </Pressable>)}
    </View>
    <View style={s.row}>{series.map((n,i)=>
      <View key={i} style={s.flex}>
        <View style={{height:148,alignItems:'center',justifyContent:'flex-end',borderBottomWidth:1,borderColor:line}}>
          {n>=0&&<><T style={s.number}>{fmt(n)}</T><View style={{height:n*scale,width:'60%',backgroundColor:i===4?teal:'#abcfc9',borderTopLeftRadius:6,borderTopRightRadius:6}}/></>}
        </View>
        {series.some(v=>v<0)&&<View style={{height:65,alignItems:'center'}}>{n<0&&<><View style={{height:-n*scale,width:'60%',backgroundColor:'#e68a6c'}}/><T style={s.number}>{n}</T></>}</View>}
        <T style={[s.small,{textAlign:'center',marginTop:8}]}>{2021+i}</T>
      </View>)}</View>
    <View style={{height:1,backgroundColor:line}}/>
    <T style={s.title}>{firm.profit[3]<0?'흑자 전환':'영업이익 증가'} · {signed(change)}억 원</T>
    <T style={s.small}>2024 → 2025년  ·  영업이익률 {fmt(rate)}%</T>
    {[['매출 변화 효과',sales],['이익률 변화 효과',margin]].map(([label,n])=>
      <View style={s.row} key={label}><T>{label}</T><T style={{fontWeight:'700',color:n<0?'#ad412e':teal}}>{signed(n)}억 원</T></View>)}
  </View>
}
export default function App(){
  const [firm,pick]=useState(firms[0]);
  const wide=useWindowDimensions().width>=760;
  return <SafeAreaProvider><SafeAreaView style={{flex:1,backgroundColor:'#f2f6f7'}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
        <View style={s.row}><T style={{fontSize:28,fontWeight:'900',letterSpacing:-1}}>Finote<Text style={{color:teal}}>.</Text></T><T style={s.small}>가상 기업 체험판</T></View>
        <View style={[s.row,{justifyContent:'flex-start'}]}>
          {firms.map(f=><Pressable key={f.name} accessibilityRole="button" accessibilityState={{selected:f===firm}} onPress={()=>pick(f)} style={[s.tab,f===firm&&{backgroundColor:ink}]}><T style={f===firm?s.white:{fontWeight:'600'}}>{f.name}</T></Pressable>)}
        </View>
        <View style={{flexDirection:wide?'row':'column',gap:16}}>
          <View style={wide?s.flex:null}><Report firm={firm}/></View>
          <View style={wide?s.flex:null}>{firms.map(f=><View key={f.name} style={firm===f?null:{display:'none'}}><Notebook firm={f}/></View>)}</View>
        </View>
        <T style={s.small}>모든 수치는 학습용 예시입니다. 가정 주가는 예상 EPS에 PER을 곱한 값입니다.</T>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView></SafeAreaProvider>
}
const s=StyleSheet.create({
  page:{width:'100%',maxWidth:1000,alignSelf:'center',padding:16,paddingBottom:44,gap:18},
  card:{backgroundColor:'white',padding:18,borderRadius:22,gap:16},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  flex:{flex:1,minWidth:0},text:{fontSize:15,color:ink},small:{fontSize:13,lineHeight:19,color:muted},
  title:{fontSize:19,fontWeight:'700'},big:{fontWeight:'700',fontSize:24},
  number:{fontSize:12,fontWeight:'600',marginBottom:6},white:{color:'white',fontWeight:'700'},
  metric:{borderWidth:1,borderColor:line,padding:12,gap:4,borderRadius:14},
  active:{borderColor:teal,backgroundColor:'#ecfaf6'},
  tab:{borderRadius:24,backgroundColor:'white',paddingVertical:13,paddingHorizontal:18},
  field:{fontSize:18,fontWeight:'600',padding:12,borderRadius:12,borderWidth:1,borderColor:line,color:ink,marginTop:5},
  result:{padding:16,backgroundColor:'#e5f6f1',borderRadius:14,gap:5},
  price:{fontWeight:'800',fontSize:28,color:teal},
  save:{padding:16,alignItems:'center',backgroundColor:teal,borderRadius:14},
});
