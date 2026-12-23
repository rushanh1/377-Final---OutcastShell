"use strict";
const { createApp } = require("./lib/app");
const app = createApp();
if (require.main === module) {
  app.listen(process.env.PORT || 3000, () =>
    console.log("OutcastShell: http://localhost:" + (process.env.PORT || 3000)),
  );
}
module.exports = app;
