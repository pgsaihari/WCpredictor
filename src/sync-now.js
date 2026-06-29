require('dotenv').config();
const { syncFixtures } = require('./sync');

syncFixtures()
  .then((result) => {
    console.log('Sync completed:', result);
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
