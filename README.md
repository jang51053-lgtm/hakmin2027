# 학민 2027

학민정부(민주)와 학민증권(경제), 성장(레벨업)을 하나의 학생 계정으로 묶은 학급 운영 웹앱입니다.
기준 문서는 저장소 밖의 `settings/hakmin_2027_master_plan_v1.1.md`와 `settings/decisions.md`입니다.

## 실행

```bash
npm install
npm run dev     # 개발 서버 (미리보기)
npm run build   # 배포용 빌드 (dist/)
```

## 구조

- `src/data/repository.ts` — 데이터 창구 인터페이스. 화면은 이것만 씁니다.
- `src/data/mock/` — 지금 쓰는 가짜 데이터(가상 학생). 나중에 Supabase 구현으로 교체합니다.
- `src/pages/` — 로그인, 공간 선택, 학민정부, 학민증권, 성장, 교사 관리

## 테스트 계정 (가짜 데이터 전용)

`src/data/mock/seed.ts`에 있습니다. 실제 학생 정보나 비밀키는 이 저장소에 넣지 않습니다.
