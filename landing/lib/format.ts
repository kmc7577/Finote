// 숫자 표기. 기존 앱(dist/app.js)의 nf·signed·cash·krw와 같은 규칙이며, 계산 코드를 받기 전에도 쓴다.
const nf = (n: number, d = 0) => Number(n).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
const signed = (n: number, d = 1, s = "%") => sign(n) + nf(Math.abs(n), d) + s;
function cash(n: number, prec = 2, plus = false) {
  const a = Math.abs(n), tr = a >= 10000;
  const small = a > 0 && a < 1 ? Math.min(4, 1 - Math.floor(Math.log10(a))) : a > 0 && a < 100 && !Number.isInteger(a) ? 2 : 0;
  return (plus ? sign(n) : n < 0 ? "−" : "") + (tr ? nf(a / 10000, prec) : nf(a, small)) + (tr ? "조" : "억");
}
export const fmt = { nf, signed, cash, krw: (n: number) => cash(n) + " 원" };
