import 'dotenv/config';
import { createApp } from './app.js';
import { startReviewWorker } from './queues/reviewQueue.js';
import { startSlaWorker } from './queues/slaQueue.js';

const port = Number(process.env.PORT) || 4000;
const app = createApp();

startReviewWorker();
startSlaWorker();

app.listen(port, () => {
  console.log(`UR API listening on http://localhost:${port}`);
  console.log(`OpenAPI UI: http://localhost:${port}/docs`);
});
