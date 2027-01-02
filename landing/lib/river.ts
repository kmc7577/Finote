// 높이는 금액 축이 아니다. 기준 위와 아래에서 각각 순서를 보존하고,
// 큰 변화 하나가 앞선 작은 움직임을 가리지 않게 한다.
export function riverHeights(levels: number[], scale: number) {
  const unit = scale || Math.max(...levels.map(Math.abs)) || 1;
  // 부동소수점 잔차로 배가 출렁이지 않도록 같은 높이에 놓는다.
  const normalized = levels.map(v => Math.round(v / unit * 1e12) / 1e12);
  const ranks = (sign: number) => [...new Set(normalized.filter(v => v * sign > 0))]
    .sort((a, b) => Math.abs(a) - Math.abs(b));
  const up = ranks(1);
  const down = ranks(-1);
  return normalized.map(v => {
    if (v === 0) return 50;
    const side = v > 0 ? up : down;
    // 순서와 압축한 변동 폭을 절반씩 쓴다. 연속 상승·하락도 한 칸의 여유를 둔다.
    const rank = (side.indexOf(v) + 1) / (side.length + 1);
    const size = Math.cbrt(Math.abs(v) / (Math.abs(v) + 0.5));
    return 50 - Math.sign(v) * 44 * (rank + size) / 2;
  });
}
