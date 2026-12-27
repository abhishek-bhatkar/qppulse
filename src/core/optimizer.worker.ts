import { minimumClosures, type SearchInput } from './optimizer'

self.onmessage = (event: MessageEvent<SearchInput>) => {
  self.postMessage(minimumClosures(event.data))
}
