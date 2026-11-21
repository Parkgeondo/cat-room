// 작업 PSD → ../tabby_basecolor.png 로 내보내기 (포토샵: 파일 ▸ 스크립트 ▸ 찾아보기… 로 이 파일 실행)
// '참고용' 이 이름에 들어간 레이어는 잠깐 숨겼다가 내보낸 뒤 원래대로 돌린다.
// 블렌더: 이미지 에디터에서 tabby_basecolor_edit 를 고르고 Alt+R (Reload) 하면 바로 반영된다.
#target photoshop
(function () {
  if (!app.documents.length) { alert('먼저 tabby_basecolor_work.psd 를 열어 주세요'); return; }
  var doc = app.activeDocument;
  var dir = File($.fileName).parent;
  var out = File(dir.parent + '/tabby_basecolor.png');
  var hidden = [];
  for (var i = 0; i < doc.layers.length; i++) {
    var l = doc.layers[i];
    if (l.name.indexOf('참고용') >= 0 && l.visible) { l.visible = false; hidden.push(l); }
  }
  var dup = doc.duplicate('export', true); // 보이는 레이어만 합친 복사본
  dup.flatten();
  if (dup.mode !== DocumentMode.RGB) dup.changeMode(ChangeMode.RGB);
  dup.bitsPerChannel = BitsPerChannelType.EIGHT;
  var o = new PNGSaveOptions();
  o.compression = 6;
  dup.saveAs(out, o, true, Extension.LOWERCASE);
  dup.close(SaveOptions.DONOTSAVECHANGES);
  for (var j = 0; j < hidden.length; j++) hidden[j].visible = true;
  doc.save();
  alert('내보냈어요: ' + decodeURI(out.fsName) + '\n블렌더에서 Alt+R 로 다시 불러오세요.');
})();
