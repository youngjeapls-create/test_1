# 관찰 기록 백업

`notes.json`은 아티팩트 "피타고라스 정리 움직여 보기"의 공유 기록(`notes` 컬렉션)을 그대로 옮긴 백업입니다.

- **실시간 저장 위치:** 아티팩트 저장소. 페이지는 보안 정책 때문에 GitHub에 직접 읽거나 쓸 수 없습니다.
- **이 파일:** 백업을 요청하면 그 시점의 기록 전체를 덮어써서 커밋합니다. 이전 상태는 git 기록(`git log -- site/pythagoras/data/notes.json`)으로 볼 수 있습니다.

## 형식

```json
{
  "artifact": "아티팩트 slug",
  "collection": "notes",
  "backed_up_at": "백업 날짜",
  "docs": [
    { "id": "작성자 id(이름이 아닌 식별용 문자열)", "updatedAt": "...",
      "items": [ { "beta": 53.13, "bc": 5, "stage": 1, "shape": "square", "note": "메모", "at": 1796890000000 } ] }
  ]
}
```

- `beta`: 각 B(도), `bc`: 빗변 BC의 길이, `stage`: 0 진술 · 1 증명 구조 · 2 일반화, `shape`: square · tri · semi, `at`: 저장 시각(밀리초)
- 이름은 저장하지 않습니다. 페이지는 화면에 보일 때마다 id로 이름을 찾아 표시합니다.
