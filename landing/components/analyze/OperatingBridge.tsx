import { bridgeLabels, operatingBridge } from "@/lib/operating-bridge";
import styles from "./OperatingBridge.module.css";

type Props = { sales: number; op: number; revenue: string };

export default function OperatingBridge({ sales, op, revenue }: Props) {
  const chart = operatingBridge(sales, op);
  if (!chart) return <p className="mt-3">비교할 금액을 확인할 수 없어요.</p>;
  if (!sales && !op) return <p className="mt-2 font-semibold">{revenue}과 영업이익은 달라지지 않아요.</p>;
  const costs = sales - op;
  const { format, rounding } = bridgeLabels(sales, op);
  const rows = [
    [revenue + " 변화", chart.sales],
    [costs > 0 ? "늘어난 비용을 빼요" : costs < 0 ? "줄어든 비용을 더해요" : "영업비용", chart.expenses],
    ["영업이익 변화", chart.profit],
  ] as const;
  return <figure className={styles.bridge}>
    <figcaption className="sr-only">기준 실적에 비해 영업이익이 얼마나 달라졌나요?</figcaption>
    <dl>
      {rows.map(([label, bar]) => (
        <div key={label} className={styles.step}>
          <dt>{label}</dt>
          <dd>
            <span>{format(bar.delta)}</span>
            <div aria-hidden="true" className={styles.plot}>
              <i className={styles.axis} style={{left:chart.zero+"%"}}/>
              {bar.width > 0 && <i className={styles.bar} style={{left:bar.left+"%", width:bar.width+"%"}}/>}
            </div>
          </dd>
        </div>
      ))}
    </dl>
    {rounding && <p className="mt-2 text-sm text-muted">금액을 각각 반올림해 끝자리가 다를 수 있어요.</p>}
  </figure>;
}
