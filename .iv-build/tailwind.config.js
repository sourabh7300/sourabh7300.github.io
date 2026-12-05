const path = require('path');
module.exports = {
  content: [path.join(__dirname, '../ideaveda-app.html'), path.join(__dirname, 'app.bundle.js')],
  theme: { extend: {} },
  plugins: []
};
