export function createNativeCashierView(id: string, statusBar: number) {
  // The current WebView in App-vue's logic layer is hidden. Attach to the visible page instead.
  const pages = getCurrentPages();
  const page = pages[pages.length - 1] as { $getAppWebview?: () => PlusWebviewWebviewObject } | undefined;
  const parent = page?.$getAppWebview?.();
  if (!parent) return null;

  const view = plus.webview.create("", id, {
    // 56px header, 26px secure row and the 146px space reserved for the bottom tray.
    top: `${statusBar + 82}px`, bottom: "146px", plusrequire: "none",
    // The QR is drawn on a canvas, which Android's accelerated WebView can omit when saving.
    hardwareAccelerated: false,
  });
  view.setJsFile("_www/static/app/cashier-navigation.js");
  return {
    view,
    load(url: string) {
      parent.append(view);
      view.loadURL(url);
    },
  };
}

export function closeNativeCashierView(view: PlusWebviewWebviewObject) {
  view.removeFromParent();
  view.close();
}
