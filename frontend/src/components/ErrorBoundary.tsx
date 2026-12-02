import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertOctagon, RotateCcw, Home } from 'lucide-react';
import { Button } from './ui/Button';
import { Card, CardTitle, CardDescription, CardContent, CardFooter } from './ui/Card';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Vaultify UI Error Boundary Caught Exception:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: undefined });
    window.location.reload();
  };

  public override render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen bg-brand-bg flex items-center justify-center p-4">
          <Card variant="glow" className="max-w-md w-full border-red-500/30">
            <CardTitle className="text-red-400">
              <AlertOctagon className="w-5 h-5 text-red-400" />
              Security Safe Mode Triggered
            </CardTitle>
            <CardDescription className="mt-2 text-brand-muted">
              An unexpected render error occurred. To preserve cryptographic state integrity, the current view was terminated safely.
            </CardDescription>

            <CardContent>
              <div className="bg-brand-bg/80 p-3 rounded-lg border border-brand-border text-xs font-mono text-red-300/85 break-words max-h-36 overflow-y-auto">
                {this.state.error?.message || 'Unknown runtime error'}
              </div>
            </CardContent>

            <CardFooter className="flex justify-between gap-3">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Home className="w-4 h-4" />}
                onClick={() => (window.location.href = '/')}
              >
                Return Home
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<RotateCcw className="w-4 h-4" />}
                onClick={this.handleReset}
              >
                Reload App
              </Button>
            </CardFooter>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

