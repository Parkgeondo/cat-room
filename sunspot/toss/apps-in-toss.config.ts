import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'nearthecat',
  webBundleDir: 'dist',
  navigationBar: { withBackButton: true, withTitle: true },
  webView: {
    bounces: false, pullToRefreshEnabled: false, overScrollMode: 'never',
    allowsBackForwardNavigationGestures: false,
  },
  permissions: [],
});
