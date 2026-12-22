// 로고: 드라이브 기획안 6번 시안 ‘살짝 기운 돛단배’를 벡터로 옮겼다. 색은 나루 파랑.
// 왼쪽 돛이 더 높고, 선체 윗변은 오른쪽이 약 7° 높다. 물결·그림자는 넣지 않는다.
export const BOAT =
  "M14.6 7.3 15.6 16.6 9.6 17.7zM16.1 9.05 22.1 15.7 17.1 16.4zM6.8 20 25.4 17.8C24.6 22.4 20.5 24.4 16 24.7 11.5 25 8.6 23.2 6.8 20z";

// 앱 아이콘: 파란 사각형 안의 흰 배(배가 가로 약 58%, 세로 약 55%).
// 글자 옆 로고: 흰 바탕에 파란 배만, 배 높이는 글자 높이의 약 75%.
export default function Mark({
  className = "",
  bare = false,
}: {
  className?: string;
  bare?: boolean;
}) {
  if (bare) {
    return (
      <svg viewBox="6.3 6.8 19.6 18.4" aria-hidden="true" className={className}>
        <path d={BOAT} fill="var(--color-blue)" stroke="var(--color-blue)" strokeWidth=".5" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="var(--color-blue)" />
      <path d={BOAT} fill="#fff" stroke="#fff" strokeWidth=".5" strokeLinejoin="round" />
    </svg>
  );
}
