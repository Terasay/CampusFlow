import { createWorker, OEM, PSM } from 'tesseract.js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import { readLines } from './readLines'

export async function scan(
  image: File,
  instructors: string[],
  language: string,
  onProgress?: (value: number) => void,
) {
  const languages =
    language === 'kk'
      ? 'kaz+rus+eng'
      : language === 'en'
        ? 'eng+rus+kaz'
        : 'rus+eng+kaz'
  let worker
  try {
    worker = await createWorker(languages, OEM.LSTM_ONLY, {
      langPath: '/ocr',
      workerPath,
      corePath,
      workerBlobURL: false,
      cacheMethod: 'write',
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') onProgress?.(progress)
      },
      errorHandler: () => {},
    })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    const { data } = await worker.recognize(image)
    return { text: data.text, rows: readLines(data.text, instructors) }
  } catch {
    throw Error('Не удалось прочитать файл. Проверьте формат и качество.')
  } finally {
    await worker?.terminate()
  }
}
