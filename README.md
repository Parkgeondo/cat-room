# 볕자리 | 호두의 서재 4

[호두와 함께 집중하기](https://parkgeondo.github.io/cat-room/)

창가의 고양이 호두와 함께 시간을 보내는 3D 집중 타이머입니다. Chrome 또는 Edge에서 WebGL 2를 사용할 수 있어야 합니다.

![창가에서 기다리는 호두](sunspot/preview/App.png)

## 사용 방법

- 집중 시간을 다이얼로 돌리거나 15분, 25분, 50분 중에서 고릅니다. 집중을 시작하면 호두가 방석 위에서 눈을 감고 쉽니다.
- 고양이를 누르면 눈인사를 하고, 대기 중에 책상을 누르면 그쪽으로 걸어갑니다. 드래그로 시점을 바꾸고 휠로 확대합니다.
- 집중하는 동안 다른 고양이가 무작위로 놀러 와 함께 쉬다 갑니다. 방문은 기기 안에서 재현하며 다른 사용자와 연결되지 않습니다.
- 집중 기록은 현재 브라우저에만 저장됩니다. 사진 버튼으로 현재 3D 장면을 기기에 저장할 수 있습니다.

![집중 중인 호두](sunspot/preview/Focus.png)

## 개발과 배포

이 브랜치의 새 앱은 `sunspot/`에 있습니다. 기존 프로젝트는 저장소 루트에 그대로 남아 있습니다.

```sh
cd sunspot
npm ci
npm test
npm run dev
```

Node.js 22.14에서 확인했습니다. `npm run build`는 모델과 서재를 포함하는 단일 파일 `docs/index.html`을 생성합니다. GitHub Pages는 `hodu-study` 브랜치의 `/docs`를 사용합니다. 오프라인에서는 이 HTML을 내려받아 직접 열 수 있습니다.

[Three.js 사용 고지](docs/THREE-LICENSE.txt)
