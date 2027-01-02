# 볕자리 | 호두의 서재 4

[호두와 함께 집중하기](https://nearthecat.com/)

창가의 고양이 호두와 함께 시간을 보내는 3D 집중 타이머입니다. Chrome 또는 Edge에서 WebGL 2를 사용할 수 있어야 합니다.

![창가에서 기다리는 호두](sunspot/preview/App.png)

## 사용 방법

- 집중 시간을 다이얼로 돌리거나 15분, 25분, 50분 중에서 고릅니다. 집중을 시작하면 호두가 방석 위에서 눈을 감고 쉽니다.
- 고양이를 누르면 눈인사를 하고, 대기 중에 책상을 누르면 그쪽으로 걸어갑니다. 드래그로 시점을 바꾸고 휠로 확대합니다.
- 집중하는 동안 다른 고양이가 놀러 와 함께 쉬다 갑니다. 같은 때 집중하는 사람이 있으면 그 사람의 고양이가 오고("누군가의 실버가 왔어요"), 없으면 앱이 고른 고양이가 옵니다("실버가 놀러 왔어요"). 로그인은 필요 없고, 서버에는 집중마다 새로 뽑는 번호와 고양이 모습만 보냅니다. 집중 시간을 고르는 창에서 끌 수 있습니다.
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

Node.js 22.14에서 확인했습니다. `npm run build`는 모델과 서재를 포함하는 단일 파일 `docs/index.html`을 생성합니다. 빌드한 것을 커밋해 `hodu-study`에 올리면 GitHub Pages의 예전 주소(https://parkgeondo.github.io/cat-room/)에 공개되고, `.github/workflows/nearthecat.yml`이 [nearthecat](https://github.com/Parkgeondo/nearthecat) 저장소로 옮겨 https://nearthecat.com/ 에도 공개합니다. 기록은 주소마다 따로 저장됩니다. 나중에 예전 주소를 닫을 때 쓸, 기록을 새 주소로 보내는 이사 안내 화면은 `moved` 브랜치에 있습니다. 오프라인에서는 이 HTML을 내려받아 직접 열 수 있습니다.

[Three.js 사용 고지](docs/THREE-LICENSE.txt)
