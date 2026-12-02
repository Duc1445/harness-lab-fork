import { createApp } from './app'

const port = Number(process.env.PORT ?? 3000)

createApp().listen(port, '127.0.0.1', () => {
  console.log(`harness-lab đang chạy tại http://localhost:${port}`)
})
