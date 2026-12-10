/* Drafting Ink 기본 테마 — 디자인 데이터만 있다(코드 없음). engine.js보다 먼저 불러온다.
 * 세 단계: 크림 종이 위 흑연 연필 → 파란 청사진 위 흰 철선 → 검정 위 시안 홀로그램. 강조색 = 다음 단계의 색.
 */
window.DI_THEME = {
  name: 'Drafting Ink',
  stages: {
    paper:     { bg: '#EDE6D5', line: '#16161A', accent: '#1B3ED2', grid: '#1B3ED2', label: '#16161A', core: '#FFFFFF', gridAlpha: [0.13, 0.26],
                 blend: 'multiply', grain: true, grainColors: ['#C9BFA8', '#FBF6EA', '#8F8572'] },
    blueprint: { bg: '#1B3ED2', line: '#FFFFFF', accent: '#45F0DD', grid: '#FFFFFF', label: '#FFFFFF', core: '#FFFFFF', gridAlpha: [0.13, 0.26] },
    hologram:  { bg: '#07080A', line: '#45F0DD', accent: '#FFFFFF', grid: '#45F0DD', label: '#45F0DD', core: '#FFFFFF', gridAlpha: [0.09, 0.18] }
  },
  font: { family: 'Geist, "Inter", "Helvetica Neue", Arial, sans-serif', load: ['900 100px Geist', '700 24px Geist'], display: 900, label: 700 },
  label: { size: 24, tracking: 0.2, corner: { size: 24, tracking: 0.18 } },
  grid: { size: 60, major: 5 },
  margin: { x: 150, y: 90 }
};
