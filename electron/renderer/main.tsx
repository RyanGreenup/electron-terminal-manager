// The entry of the desktop app's window. The web build has no such file: the
// start mode of @solidjs/vite-plugin makes its entry around src/App.tsx.
import { render } from '@solidjs/web';

import App from '../../src/App';

render(() => <App />, document.body);
