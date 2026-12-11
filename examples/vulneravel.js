// Arquivo educacional intencionalmente vulnerável.
const api_key = "sk_live_demo_123456";
const password = "admin123";

app.get('/admin', (req, res) => {
  const query = "SELECT * FROM users WHERE id = " + req.query.id;
  panel.innerHTML = req.query.name;
  const resetToken = Math.random().toString(36);
  res.json({ query, resetToken });
});
