import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCheck,
  Eye,
  ShieldX,
  Wrench,
} from 'lucide-react';
import { Disclosure, Spinner } from '@heroui/react';
import type { AgentStep } from '@/types';
import { ChartView } from '@/components/ui/ChartView';
import { TOOL_LABELS } from '@/lib/tools';
import { truncate } from '@/lib/utils';

function prettyResult(value?: string) {
  if (!value) return '';
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function summarizeArgs(step: AgentStep) {
  if (!step.args) return '';
  return Object.entries(step.args)
    .slice(0, 2)
    .map(([key, value]) => `${key}: ${truncate(JSON.stringify(value) ?? '', 52)}`)
    .join('  ·  ');
}

function stepIcon(step: AgentStep) {
  if (step.status === 'denied') return ShieldX;
  if (step.status === 'error') return AlertTriangle;
  if (step.kind === 'thought') return BrainCircuit;
  if (step.kind === 'tool') return Wrench;
  if (step.kind === 'observation') return Eye;
  return CheckCheck;
}

function StepDetails({
  defaultOpen,
  trigger,
  children,
}: {
  defaultOpen: boolean;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Disclosure
      className="trace-details"
      isExpanded={open}
      onExpandedChange={setOpen}
    >
      <Disclosure.Heading>
        <Disclosure.Trigger className="trace-details__trigger">
          {trigger}
          <Disclosure.Indicator className="trace-details__indicator" />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <div className="trace-details__body">{children}</div>
      </Disclosure.Content>
    </Disclosure>
  );
}

export function AgentTrace({ steps }: { steps: AgentStep[] }) {
  if (!steps.length) {
    return <p className="panel-empty">本次回答没有工具执行轨迹。</p>;
  }

  return (
    <div className="trace">
      {steps.map((step) => {
        const Icon = stepIcon(step);
        const label =
          step.kind === 'tool'
            ? TOOL_LABELS[step.name ?? ''] ?? step.name ?? '工具'
            : step.kind === 'thought'
              ? '思考'
              : step.kind === 'observation'
                ? '观察'
                : '输出';
        const summary =
          step.kind === 'tool'
            ? summarizeArgs(step)
            : step.kind === 'observation'
              ? truncate(step.content ?? step.result ?? '', 120)
              : truncate(step.content ?? '', 140);
        const hasDetails = Boolean(step.args || step.result || step.chart);
        const time =
          typeof step.durationMs === 'number'
            ? `${Math.max(0, Math.round(step.durationMs))} ms`
            : step.status === 'denied'
              ? '已拒绝'
              : '';

        return (
          <div
            key={step.id}
            className={`trace-step trace-step--${step.kind} trace-step--${step.status}`}
          >
            <span className="trace-step__icon">
              <Icon size={13} />
            </span>
            <div className="trace-step__main">
              {hasDetails ? (
                <StepDetails
                  defaultOpen={
                    step.status === 'running' ||
                    step.status === 'error' ||
                    step.status === 'denied' ||
                    Boolean(step.chart)
                  }
                  trigger={
                    <>
                      <span className="trace-step__label">{label}</span>
                      {summary ? (
                        <span className="trace-step__summary">{summary}</span>
                      ) : null}
                      {step.status === 'running' ? (
                        <Spinner size="sm" color="accent" className="trace-step__spinner" />
                      ) : time ? (
                        <span className="trace-step__time">{time}</span>
                      ) : null}
                    </>
                  }
                >
                  {step.args ? (
                    <div className="trace-block">
                      <span className="trace-block__label">参数</span>
                      <pre>{JSON.stringify(step.args, null, 2)}</pre>
                    </div>
                  ) : null}
                  {step.result ? (
                    <div className="trace-block">
                      <span className="trace-block__label">结果</span>
                      <pre>{prettyResult(step.result)}</pre>
                    </div>
                  ) : null}
                  {step.chart ? <ChartView chart={step.chart} /> : null}
                </StepDetails>
              ) : (
                <div className="trace-step__plain">
                  <span className="trace-step__label">{label}</span>
                  {summary ? <span>{summary}</span> : null}
                  {time ? <span className="trace-step__time">{time}</span> : null}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
