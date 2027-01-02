import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        scroll: path.resolve(__dirname, 'scroll/index.html'),
        'scroll-anchor': path.resolve(__dirname, 'scroll-anchor/index.html'),
        'scroll-margin-anchor': path.resolve(
          __dirname,
          'scroll-margin-anchor/index.html',
        ),
        'scroll-margin-lists': path.resolve(
          __dirname,
          'scroll-margin-lists/index.html',
        ),
        'shared-scroll-element': path.resolve(
          __dirname,
          'shared-scroll-element/index.html',
        ),
        'shared-window-scroll': path.resolve(
          __dirname,
          'shared-window-scroll/index.html',
        ),
        'in-flow-anchoring': path.resolve(
          __dirname,
          'in-flow-anchoring/index.html',
        ),
        chat: path.resolve(__dirname, 'chat/index.html'),
        'chat-resize': path.resolve(__dirname, 'chat-resize/index.html'),
        'measure-element': path.resolve(
          __dirname,
          'measure-element/index.html',
        ),
        'resize-delivery': path.resolve(
          __dirname,
          'resize-delivery/index.html',
        ),
        'measure-element-reorder': path.resolve(
          __dirname,
          'measure-element-reorder/index.html',
        ),
        'smooth-scroll': path.resolve(__dirname, 'smooth-scroll/index.html'),
        'smooth-prepend': path.resolve(__dirname, 'smooth-prepend/index.html'),
        'stale-index': path.resolve(__dirname, 'stale-index/index.html'),
        'direct-dom-updates': path.resolve(
          __dirname,
          'direct-dom-updates/index.html',
        ),
        'lanes-change': path.resolve(__dirname, 'lanes-change/index.html'),
        'ios-deferral': path.resolve(__dirname, 'ios-deferral/index.html'),
        'command-retire': path.resolve(__dirname, 'command-retire/index.html'),
        'cached-measurements': path.resolve(
          __dirname,
          'cached-measurements/index.html',
        ),
        'moved-list': path.resolve(__dirname, 'moved-list/index.html'),
        'remount-resize': path.resolve(__dirname, 'remount-resize/index.html'),
      },
    },
  },
  resolve: {
    alias: {
      '@tanstack/react-virtual': path.resolve(__dirname, '../../src/index'),
      '@tanstack/virtual-core': path.resolve(
        __dirname,
        '../../../virtual-core/src/index',
      ),
    },
  },
})
