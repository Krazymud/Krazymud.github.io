import { analyze, type Analysis } from './assistance'

self.onmessage = (event: MessageEvent<Analysis>) => {
  self.postMessage(analyze(event.data))
}
