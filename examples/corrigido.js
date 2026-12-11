import crypto from 'node:crypto';

const apiKey = process.env.API_KEY;
app.get('/admin', authenticate, authorize('admin'), (req, res) => {
  const query = 'SELECT * FROM users WHERE id = ?';
  const resetToken = crypto.randomBytes(32).toString('hex');
  panel.textContent = req.query.name;
  res.json({ query, parameters: [req.query.id], resetToken });
});
