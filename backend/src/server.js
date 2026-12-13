import 'dotenv/config';
import { createApp } from './app.js';

const PORT = process.env.PORT || 5001;
const app = createApp();

app.listen(PORT, () => {
  console.log(`KYSA backend running on http://localhost:${PORT}`);
});
