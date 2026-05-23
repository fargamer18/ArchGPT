async function run() {
  try {
    const response = await fetch('http://localhost:3010/api/house-spec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        request: "make me a modern villa 5bhk with a basement and lift in a 120*100 ft",
        intent: "create"
      })
    });
    const data = await response.json();
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Error:', err.message);
  }
}
run();
