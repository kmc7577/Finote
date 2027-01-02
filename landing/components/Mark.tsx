// 로고: 드라이브 기획안 6번 시안 ‘살짝 기운 돛단배’를 벡터로 옮겼다. 색은 나루 파랑.
// 왼쪽 돛이 더 높고, 선체 윗변은 오른쪽이 약 7° 높다. 물결·그림자는 넣지 않는다.
export const BOAT =
  "M14.6 7.3 15.6 16.6 9.6 17.7zM16.1 9.05 22.1 15.7 17.1 16.4zM6.8 20 25.4 17.8C24.6 22.4 20.5 24.4 16 24.7 11.5 25 8.6 23.2 6.8 20z";

// 흰 헤더용 파란 배. 뱃길의 흰 배는 같은 경로를 공유한다.
export default function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="5 5 22 22" aria-hidden="true" className={className}>
      <path d={BOAT} fill="var(--color-blue)" stroke="var(--color-blue)" strokeWidth=".5" strokeLinejoin="round" />
    </svg>
  );
}
