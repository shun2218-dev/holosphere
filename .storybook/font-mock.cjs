// Stands in for Google Fonts in the story tests: whatever CSS `next/font/google`
// asks for, it gets no font. A failed fetch would fail every story.
module.exports = new Proxy({}, { get: () => '/* no web font in tests */' });
