# ChronoDesk — 스톱워치 & 알람 테스트 웹서비스

외부 프레임워크나 빌드 단계 없이 순수 HTML5, Vanilla CSS, ES Modules, Web Audio API로 제작한 경량 스톱워치·알람 테스트 웹서비스입니다.

## 주요 기능

### 스톱워치 (Stopwatch)
- `performance.now()` + `requestAnimationFrame` 기반 1/100초 고정밀 측정 및 60초 원형 다이얼
- 랩 타임 기록, 평균/최고/최저 랩 자동 하이라이트, CSV 클립보드 복사
- 키보드 단축키 지원 (`Space`: 시작/일시정지, `L`: 랩 기록, `R`: 초기화)

### 알람 (Alarm)
- 다중 알람 등록, 요일별 반복 설정(일회성/평일/주말/매일/요일 선택), 실시간 남은 시간 카운트다운
- **빠른 테스트 알람** (`+10초 테스트`, `+30초 테스트`) 및 알람음 미리듣기
- Web Audio API 기반 3종 알람음 (`클래식 차임`, `디지털 비프`, `부드러운 벨`)
- 알람 울림 모달, **5분 스누즈**, `localStorage` 자동 저장 및 라이트/다크 테마 전환

## 로컬 실행 및 테스트

```bash
# 단위 테스트 실행 (Node.js 20+)
npm test

# 정적 서버로 실행
npm start
# -> http://localhost:4173
```

## 프로젝트 구조

```text
stopwatch-alarm-web/
├── index.html             # 시맨틱 HTML5 진입 페이지
├── styles.css             # Vanilla CSS 디자인 시스템 (라이트/다크 테마)
├── time-utils.js          # 순수 시간 계산·포맷 유틸리티
├── app.js                 # 스톱워치·알람 컨트롤러 및 Web Audio 엔진
├── tests/
│   └── time-utils.test.mjs # 단위 테스트
└── package.json
```
