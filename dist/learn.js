'use strict';
function lessonList() {
  const group = (title, start, end) =>
    '<h3>' +
    title +
    '</h3><div class="footbtn">' +
    lessons
      .slice(start, end)
      .map((item, i) =>
        button('readLesson', esc(item.title), '', 'soft tiny', 'data-value="' + (start + i) + '"'),
      )
      .join('') +
    '</div>';
  popup(
    '밸류에이션 배우기',
    '<p>가상 A사로 계산해 보는 학습용 예시입니다. 실제 투자 판단이나 현재 기업의 가정에는 반영되지 않아요.</p>' +
      group('기본 개념', 0, 6) +
      group('먼저 살펴볼 평가법', 6, 10) +
      '<details><summary>다른 방법 14개 보기</summary>' +
      group('심화', 10) +
      '</details>',
    true,
  );
}
function readLesson(index) {
  const item = lessons[index];
  if (!item) return;
  popup(
    item.title,
    '<p class="caption">가상 A사 · 학습용 예시</p>' +
      item.lines.map((line) => '<p>' + esc(line) + '</p>').join('') +
      '<div class="submitrow">' +
      button('lessonList', '전체 목록', '', 'soft') +
      (index + 1 < lessons.length
        ? button('readLesson', '다음 카드', '', 'primary', 'data-value="' + (index + 1) + '"')
        : '') +
      '</div>',
    true,
  );
}
