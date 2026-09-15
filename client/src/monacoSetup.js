// Loads Monaco from the local npm package instead of @monaco-editor/react's
// default CDN loader, so the editor works offline / behind restrictive
// network policies. Importing the core editor API (instead of the full
// `monaco-editor` barrel) plus only the C/C++ language definition keeps the
// bundle from pulling in ~80 languages we never use.
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/languages/definitions/cpp/register';
import { loader } from '@monaco-editor/react';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

self.MonacoEnvironment = {
  getWorker() {
    return new EditorWorker();
  },
};

loader.config({ monaco });
