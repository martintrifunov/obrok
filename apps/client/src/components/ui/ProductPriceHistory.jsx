import {
  Box,
  Chip,
  CircularProgress,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import TrendingDownIcon from "@mui/icons-material/TrendingDown";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useProductPriceHistory } from "@/features/products/hooks/useProductQueries";

const formatShortDate = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("mk-MK", { day: "2-digit", month: "2-digit" });
};

const formatFullDate = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("mk-MK", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

const getStatusBadge = (summary) => {
  if (!summary) return null;
  const pct = summary.lastChangePercent;

  if (summary.discountStatus === "real-discount") {
    return {
      label: `Реален попуст (${pct}%)`,
      color: "success",
      icon: <TrendingDownIcon fontSize="small" />,
      tooltip: "Цената е реално намалена во однос на претходниот период",
    };
  }
  if (summary.discountStatus === "fake-discount") {
    return {
      label: `Сомнителен попуст (${pct}%)`,
      color: "warning",
      icon: <WarningAmberIcon fontSize="small" />,
      tooltip: "Цената била зголемена непосредно пред попустот",
    };
  }
  if (summary.discountStatus === "price-increase") {
    return {
      label: `Поскапено (+${pct}%)`,
      color: "error",
      icon: <TrendingUpIcon fontSize="small" />,
      tooltip: "Забележано е зголемување на цената",
    };
  }
  return null;
};

const ProductPriceHistory = ({ productId, marketId, days = 90 }) => {
  const theme = useTheme();
  const { data, isLoading, isError } = useProductPriceHistory(productId, {
    marketId,
    days,
  });

  const containerSx = {
    px: 2,
    py: 1.5,
    borderTop: `1px solid ${theme.palette.divider}`,
    backgroundColor:
      theme.palette.mode === "dark"
        ? "rgba(255, 255, 255, 0.02)"
        : "rgba(0, 0, 0, 0.015)",
  };

  if (isLoading) {
    return (
      <Box sx={{ ...containerSx, display: "flex", justifyContent: "center" }}>
        <CircularProgress size={20} />
      </Box>
    );
  }

  if (isError) {
    return (
      <Box sx={containerSx}>
        <Typography variant="caption" color="error">
          Не може да се вчита историјата на цени.
        </Typography>
      </Box>
    );
  }

  const history = data?.history ?? [];
  const summary = data?.summary;

  if (history.length === 0) {
    return (
      <Box sx={containerSx}>
        <Typography variant="caption" color="text.secondary">
          Сè уште нема забележани промени на цената за последните {days} дена.
        </Typography>
      </Box>
    );
  }

  const badge = getStatusBadge(summary);
  const chartData = history.map((entry) => ({
    date: formatShortDate(entry.recordedAt),
    fullDate: formatFullDate(entry.recordedAt),
    price: entry.price,
  }));

  return (
    <Box sx={containerSx}>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 0.75,
          mb: history.length >= 2 ? 1.5 : 0.75,
        }}
      >
        {badge && (
          <Tooltip title={badge.tooltip}>
            <Chip
              size="small"
              color={badge.color}
              icon={badge.icon}
              label={badge.label}
              sx={{ fontWeight: 600 }}
            />
          </Tooltip>
        )}
        {summary?.minPrice != null && (
          <Chip
            size="small"
            variant="outlined"
            label={`Мин: ${summary.minPrice} ден.`}
          />
        )}
        {summary?.medianPrice != null && (
          <Chip
            size="small"
            variant="outlined"
            label={`Медијана: ${summary.medianPrice} ден.`}
          />
        )}
        {summary?.maxPrice != null && (
          <Chip
            size="small"
            variant="outlined"
            label={`Макс: ${summary.maxPrice} ден.`}
          />
        )}
      </Box>

      {history.length >= 2 ? (
        <Box sx={{ width: "100%", height: 140 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 6, right: 12, bottom: 0, left: -12 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={theme.palette.divider}
              />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
                domain={["auto", "auto"]}
              />
              <RechartsTooltip
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullDate ?? ""
                }
                formatter={(value) => [`${value} ден.`, "Цена"]}
                contentStyle={{
                  backgroundColor: theme.palette.background.paper,
                  borderColor: theme.palette.divider,
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Line
                type="stepAfter"
                dataKey="price"
                stroke={theme.palette.primary.main}
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </Box>
      ) : (
        <Typography variant="caption" color="text.secondary">
          Забележана е 1 цена ({history[0].price} ден. на{" "}
          {formatShortDate(history[0].recordedAt)}). Графиконот ќе се појави при
          следна промена.
        </Typography>
      )}
    </Box>
  );
};

export default ProductPriceHistory;
