// 자동 변환 확인용 예시. 직접 쓴 보고서를 올린 뒤에는 이 폴더를 지워도 됩니다.
#set document(title: "자동 변환 예시")
#set page(paper: "a4", margin: 2.5cm)
#set text(font: "Noto Serif CJK KR", lang: "ko", size: 11pt)
#show heading: set text(font: "Noto Sans CJK KR")
#set par(justify: true)

= 자동 변환 확인용 예시

이 문서는 저장소에 올린 `.typ` 파일이 GitHub Actions에서 PDF로 바뀌는지 확인하기 위한 예시입니다.

유클리드 『원론』 제1권 명제 47은 직각삼각형 $A B C$ (직각은 $A$)에 대하여 다음을 말합니다.

$ B C^2 = A B^2 + A C^2 $

출처: #link("https://mathcs.clarku.edu/~djoyce/java/elements/bookI/propI47.html")[유클리드 『원론』 I.47 (David E. Joyce 편)]
