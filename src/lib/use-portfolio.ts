import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchPortfolio, type PortfolioPayload } from "@/lib/api/portfolio";
import { ensurePortfolioPriceSnapshot } from "@/lib/api/prices";
import { toast } from "sonner";

export const PORTFOLIO_KEY = ["portfolio"] as const;

// Mỗi lần tải trang chỉ hỏi một lần; server quyết định đây có phải lần đầu trong ngày không.
let priceCheckStarted = false;

export function usePortfolio() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: PORTFOLIO_KEY,
    queryFn: () => fetchPortfolio(),
    staleTime: 5_000,
  });

  useEffect(() => {
    if (!query.data || priceCheckStarted) return;
    priceCheckStarted = true;

    void ensurePortfolioPriceSnapshot()
      .then((updated) => {
        if (!updated) return;
        const { status, ...portfolio } = updated;
        queryClient.setQueryData(PORTFOLIO_KEY, portfolio);
        for (const entry of Object.values(status)) {
          if (!entry.ok) toast.warning(`${entry.label}: thất bại (${entry.detail})`);
        }
      })
      .catch((error: unknown) => {
        console.error("[price snapshot]", error);
        toast.warning("Không tự cập nhật được giá. Bấm nút cập nhật giá để thử lại.");
      });
  }, [query.data, queryClient]);

  return query;
}

export function usePortfolioMutation<TArgs>(
  fn: (args: TArgs) => Promise<PortfolioPayload>,
  ok = "Đã lưu",
  refreshCalendar = false,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      qc.setQueryData(PORTFOLIO_KEY, data);
      if (refreshCalendar) {
        void qc.invalidateQueries({ queryKey: ["calendar"] });
      }
      toast.success(ok);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Không lưu được");
    },
  });
}
