# 보고서 (Typst)

`reports/` 아래에 보고서마다 폴더를 하나씩 만들고, 본문 파일 이름을 **`main.typ`**로 두면 GitHub가 자동으로 같은 폴더에 **`main.pdf`**를 만들어 커밋합니다.

```
reports/
  pythagoras-inquiry/
    main.typ        ← 본문 (이 이름이어야 변환됩니다)
    chapter1.typ    ← main.typ에서 #include 하는 파일은 이름 자유
    refs.bib
    figures/
    main.pdf        ← 자동으로 생김
```

## 올리는 방법
1. 저장소 Code 탭 → **Add file → Upload files**
2. 파일을 끌어다 놓을 때 경로를 `reports/폴더이름/` 아래로 맞춥니다. (폴더째 끌어다 놓아도 됩니다.)
3. **Commit changes** → 1~2분 뒤 **Actions** 탭에서 "Typst to PDF"가 초록 체크면 성공입니다.

## 글꼴
- 서버에는 **Noto Serif CJK KR**, **Noto Sans CJK KR** 한글 글꼴이 설치됩니다.
- 다른 글꼴(예: IBM Plex Sans KR, 나눔명조)을 쓰려면 글꼴 파일(`.ttf`, `.otf`)을 `typst/fonts/`에 넣어 주세요.

## 직접 만든 템플릿 (`@local/...`)
문서가 `#import "@local/이름:버전": *`처럼 내 컴퓨터에만 있는 패키지를 쓰면, 그 패키지 폴더를 다음 위치에 넣어 주세요.

```
typst/packages/local/이름/버전/   (typst.toml이 들어 있는 폴더)
```

`@preview/...` 패키지(Typst Universe)는 서버가 자동으로 내려받습니다.

## 실패했을 때
Actions 탭에서 실패한 실행을 누르고 **Compile reports/\*\*/main.typ** 단계를 펼치면 어느 파일 몇째 줄이 문제인지 나옵니다.

## 주의
저장소가 공개이면 올린 `.typ`와 PDF를 누구나 볼 수 있습니다.
