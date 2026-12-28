import React from 'react';

// Removes the stored app files only. Tasks, books and settings live elsewhere and stay.
const clearAppCacheAndReload = async () => {
  try {
    const registrations = (await navigator.serviceWorker?.getRegistrations()) || [];
    await Promise.all(registrations.map((registration) => registration.unregister()));
    const cacheNames = window.caches ? await caches.keys() : [];
    await Promise.all(cacheNames.map((name) => caches.delete(name)));
  } catch (err) {
    console.warn('Clearing the app cache failed:', err);
  }
  window.location.reload();
};

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 20, color: 'red', fontFamily: 'sans-serif' }}>
          <h2>Ein Fehler ist aufgetreten</h2>
          <p>Deine Daten bleiben erhalten.</p>
          <pre>{this.state.error && this.state.error.toString()}</pre>
          <button onClick={clearAppCacheAndReload} style={{ padding: 10, marginTop: 10 }}>Cache leeren und Neustarten</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
