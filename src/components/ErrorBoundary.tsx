import { Component, type ReactNode } from 'react';

/** Keeps a crash from blanking the app; the project is autosaved, so a reload is safe. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <div className="crash-card">
          <h2>Something went wrong · صار خطأ</h2>
          <p>Your work is saved automatically. Reload to continue. · شغلك محفوظ تلقائياً، اعمل تحديث للصفحة وكمّل.</p>
          <code>{this.state.error.message}</code>
          <button className="btn primary" onClick={() => location.reload()}>Reload · تحديث</button>
        </div>
      </div>
    );
  }
}
