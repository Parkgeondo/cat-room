// 고양이 털 텍스처 작업용 PSD 만들기 (포토샵: 파일 ▸ 스크립트 ▸ 찾아보기… 로 이 파일 실행)
// 결과: 같은 폴더의 tabby_basecolor_work.psd
//   맨 아래  원본 텍스처              ../tabby_basecolor.png
//            머리 대칭 A / B (숨김)   코가 삐뚤어진 걸 바로잡을 때 켜고, 마스크로 코 주변만 남긴다
//            수정 (여기에 칠하기)     AI 고양이 이미지 붙이기·도장·복구 브러시는 이 위에서
//            늘어난 곳 표시 (숨김)    주황 = 텍스처가 늘어나 흐린 곳, 빨강 = 아주 심한 곳, 파랑 = 지나치게 촘촘한 곳
//   맨 위    UV 선                    면 경계 (내보낼 때는 자동으로 빠진다)
#target photoshop
(function () {
  var dir = File($.fileName).parent;
  var tex = dir.parent;
  var psd = File(dir + '/tabby_basecolor_work.psd');
  if (psd.exists && !confirm('tabby_basecolor_work.psd 가 이미 있어요. 새로 만들까요? (지금 파일은 덮어써집니다)')) return;

  var doc = app.open(File(tex + '/tabby_basecolor.png'));
  doc.activeLayer.isBackgroundLayer = false;
  doc.activeLayer.name = '원본 텍스처';

  function place(path, name, visible, opacity) {
    var src = app.open(File(path));
    src.activeLayer.isBackgroundLayer = false;
    var l = src.activeLayer.duplicate(doc, ElementPlacement.PLACEATBEGINNING);
    src.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = doc;
    l.name = name;
    l.opacity = opacity;
    l.visible = visible;
    return l;
  }

  place(dir + '/head_mirror_A.png', '머리 대칭 A (코 진하게)', false, 100);
  place(dir + '/head_mirror_B.png', '머리 대칭 B (코 작게)', false, 100);
  var work = doc.artLayers.add();
  work.name = '수정 (여기에 칠하기)';
  place(dir + '/fix_stretch_map.png', '늘어난 곳 표시 (참고용)', false, 100);
  place(dir + '/uv_lines.png', 'UV 선 (참고용)', true, 35);

  doc.activeLayer = work;
  var o = new PhotoshopSaveOptions();
  o.layers = true;
  doc.saveAs(psd, o, false, Extension.LOWERCASE);
})();
