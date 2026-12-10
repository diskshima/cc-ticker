import { Exchange, getBidAsk } from '../functions/src/tickers';

getBidAsk(process.argv[2] as Exchange, process.argv[3]).then(console.log);
