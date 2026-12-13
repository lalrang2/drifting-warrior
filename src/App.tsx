import type { CSSProperties } from 'react';

const shellStyle: CSSProperties = {
  width: '100%',
  minHeight: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#14182B',
  color: '#F6E7CB',
  fontFamily: 'monospace',
  textAlign: 'center',
  padding: '16px',
  boxSizing: 'border-box',
  overscrollBehavior: 'none',
};

export function App() {
  return (
    <main style={shellStyle} data-testid="app-shell">
      <h1
        style={{
          fontSize: '24px',
          margin: '0 0 8px 0',
          letterSpacing: '1px',
          textShadow: '1px 1px 0 #1A1E33',
        }}
      >
        Drifting Warrior: Race Against Time and Greed
      </h1>
      <p
        style={{
          fontSize: '12px',
          margin: 0,
          color: '#90E0EF',
          textShadow: '1px 1px 0 #1A1E33',
        }}
      >
        Engine Scaffold Ready
      </p>
    </main>
  );
}

export default App;
