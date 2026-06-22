import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
	ChoiceChips,
	EmptyState,
	InlineBadge,
	ScreenContainer,
	SectionCard,
	SectionTitle,
} from '../components/ui';
import { useBudgetData } from '../context/BudgetDataContext';
import { formatIsoDate } from '../domain/date';
import { formatCurrency } from '../domain/money';
import type { OverviewSegment, OverviewSummary, PeriodFilter, StatementRow } from '../domain/types';
import { useAppTheme } from '../context/AppThemeContext';
import type { AppTheme } from '../theme';

const PERIOD_OPTIONS: Array<{ label: string; value: PeriodFilter }> = [
	{ label: 'Day', value: 'day' },
	{ label: 'Week', value: 'week' },
	{ label: 'Pay period', value: 'payPeriod' },
	{ label: 'Month', value: 'month' },
	{ label: 'Rest of Year', value: 'year' },
];

type AdviceItem = {
	id: string;
	text: string;
};

function buildSuggestions({
	currencyCode,
	hasAnyEntries,
	locale,
	selectedPeriod,
	summary,
}: {
	currencyCode: string;
	hasAnyEntries: boolean;
	locale: string;
	selectedPeriod: PeriodFilter;
	summary: OverviewSummary;
}): AdviceItem[] {
	const advice: AdviceItem[] = [];
	const biggestExpense = summary.expenseSegments[0];

	if (!hasAnyEntries) {
		return [
			{
				id: 'add-first-entries',
				text: 'Add a few income and expense entries so this section can start giving you tailored suggestions.',
			},
		];
	}

	if (selectedPeriod === 'payPeriod' && !summary.hasPrimaryIncome) {
		return [
			{
				id: 'primary-income-needed',
				text: 'Mark one recurring income as your primary pay-period anchor so pay-period suggestions can use the right range.',
			},
		];
	}

	if (summary.spendingMoney < 0) {
		advice.push({
			id: 'over-budget',
			text: `You are ${formatCurrency(Math.abs(summary.spendingMoney), currencyCode, locale)} over your current buffer for this range.${biggestExpense ? ` Start by trimming ${biggestExpense.categoryName} first.` : ''}`,
		});
	} else if (summary.totalIncome > 0 && summary.totalExpenses >= summary.totalIncome * 0.85) {
		advice.push({
			id: 'close-limit',
			text: `You are close to your limit. Only ${formatCurrency(summary.spendingMoney, currencyCode, locale)} is left after current and upcoming expenses.`,
		});
	} else {
		advice.push({
			id: 'healthy-buffer',
			text: `You still have ${formatCurrency(summary.spendingMoney, currencyCode, locale)} left in this range. Keep an eye on the remaining scheduled expenses before treating it as fully free to spend.`,
		});
	}

	if (
		biggestExpense &&
		summary.totalExpenses > 0 &&
		biggestExpense.amountCents >= Math.max(5000, Math.round(summary.totalExpenses * 0.3))
	) {
		advice.push({
			id: 'big-category',
			text: `${biggestExpense.categoryName} is one of your biggest cost drivers in this range. If it is optional, trimming that category will free up the most room.`,
		});
	}

	if (
		summary.upcomingExpenseSubtotal > 0 &&
		summary.upcomingExpenseSubtotal >= Math.max(1000, Math.round(summary.totalExpenses * 0.4))
	) {
		advice.push({
			id: 'upcoming-heavy',
			text: `${formatCurrency(summary.upcomingExpenseSubtotal, currencyCode, locale)} of your expense stack is still upcoming, so avoid spending as if your current cash position is final.`,
		});
	}

	return advice.slice(0, 4);
}

function StackedBar({
	currencyCode,
	label,
	locale,
	scaleTotal,
	segments,
	styles,
	total,
}: {
	currencyCode: string;
	label: string;
	locale: string;
	scaleTotal: number;
	segments: OverviewSegment[];
	styles: ReturnType<typeof createStyles>;
	total: number;
}) {
	const widthPercent = total > 0 ? Math.max((total / scaleTotal) * 100, 3) : 0;

	return (
		<View style={styles.barGroup}>
			<View style={styles.barHeader}>
				<Text style={styles.barLabel}>{label}</Text>
				<Text style={styles.barValue}>{formatCurrency(total, currencyCode, locale)}</Text>
			</View>
			<View style={styles.track}>
				<View style={[styles.stack, { width: `${widthPercent}%` as const }]}>
					{segments.map((segment) => (
						<View
							key={`${label}-${segment.categoryId}`}
							style={[styles.segment, { backgroundColor: segment.categoryColor, flex: Math.max(segment.amountCents, 1) }]}
						/>
					))}
				</View>
			</View>
			<View style={styles.legend}>
				{segments.map((segment) => (
					<View key={segment.categoryId} style={styles.legendRow}>
						<View style={styles.legendLeft}>
							<View style={[styles.legendDot, { backgroundColor: segment.categoryColor }]} />
							<Text style={styles.legendLabel}>{segment.categoryName}</Text>
						</View>
						<Text style={styles.legendValue}>{formatCurrency(segment.amountCents, currencyCode, locale)}</Text>
					</View>
				))}
			</View>
		</View>
	);
}

function StatementItem({
	currencyCode,
	locale,
	row,
	styles,
}: {
	currencyCode: string;
	locale: string;
	row: StatementRow;
	styles: ReturnType<typeof createStyles>;
}) {
	return (
		<View style={styles.statementRow}>
			<View style={styles.statementCopy}>
				<View style={styles.statementTitleRow}>
					<Text style={styles.statementTitle}>{row.categoryName}</Text>
					<InlineBadge label={row.kind === 'income' ? 'Income' : 'Expense'} tone={row.kind === 'income' ? 'positive' : 'warning'} />
				</View>
				<Text style={styles.statementBody}>{formatIsoDate(row.date, locale)}</Text>
				{row.note ? <Text style={styles.statementBody}>{row.note}</Text> : null}
			</View>
			<Text style={styles.statementAmount}>
				{row.kind === 'income' ? '+' : '-'}
				{formatCurrency(row.amountCents, currencyCode, locale)}
			</Text>
		</View>
	);
}

export function OverviewScreen() {
	const { theme } = useAppTheme();
	const styles = useMemo(() => createStyles(theme), [theme]);
	const { currencyCode, entries, locale, overviewSummary, selectedPeriod, setSelectedPeriod } = useBudgetData();
	const hasAnyEntries = entries.length > 0;
	const suggestions = useMemo(
		() =>
			overviewSummary
				? buildSuggestions({
					currencyCode,
					hasAnyEntries,
					locale,
					selectedPeriod,
					summary: overviewSummary,
				})
				: [],
		[currencyCode, hasAnyEntries, locale, overviewSummary, selectedPeriod]
	);

	if (!overviewSummary) {
		return null;
	}
	const hasAnyData = overviewSummary.totalIncome > 0 || overviewSummary.totalExpenses > 0;
	const scaleTotal = Math.max(overviewSummary.totalIncome, overviewSummary.totalExpenses, 1);

	return (
		<ScreenContainer>
			<SectionCard>
				<SectionTitle
					title="Budget range"
				/>
				<ChoiceChips onChange={setSelectedPeriod} options={PERIOD_OPTIONS} selected={selectedPeriod} singleLine />
				{overviewSummary.range ? <Text style={styles.rangeLabel}>{overviewSummary.range.label}</Text> : null}
			</SectionCard>
			{selectedPeriod === 'payPeriod' && !overviewSummary.hasPrimaryIncome ? (
				<SectionCard>
					<EmptyState
						body="Mark one recurring income entry as the primary pay-period anchor in the Income tab to unlock this filter."
						title="Pay period needs a primary income"
					/>
				</SectionCard>
			) : !hasAnyEntries ? (
				<SectionCard>
					<EmptyState
						body="Add income and expenses to start building the stacked bars, spending-money total, and recent statement."
						title="Your budget is empty"
					/>
				</SectionCard>
			) : (
				<>
					<SectionCard tone="accent">
						<SectionTitle
							description="Income plus savings minus current expenses and upcoming expenses in the selected range."
							title="Total spending money"
						/>
						<Text style={styles.spendingMoney}>{formatCurrency(overviewSummary.spendingMoney, currencyCode, locale)}</Text>
					</SectionCard>
					<SectionCard>
						<SectionTitle
							title="Income vs expenses"
						/>
						{hasAnyData ? (
							<>
								<StackedBar
									currencyCode={currencyCode}
									label="Income"
									locale={locale}
									scaleTotal={scaleTotal}
									segments={overviewSummary.incomeSegments}
									styles={styles}
									total={overviewSummary.totalIncome}
								/>
								<StackedBar
									currencyCode={currencyCode}
									label="Expenses"
									locale={locale}
									scaleTotal={scaleTotal}
									segments={overviewSummary.expenseSegments}
									styles={styles}
									total={overviewSummary.totalExpenses}
								/>
							</>
						) : (
							<EmptyState
								body="There are no scheduled income or expense occurrences inside this range yet."
								title="Nothing lands in this period"
							/>
						)}
					</SectionCard>
					<SectionCard>
						<SectionTitle
							description="A few quick prompts based on your current range and spending pattern."
							title="Suggestions"
						/>
						<View style={styles.suggestionList}>
							{suggestions.map((item) => (
								<View key={item.id} style={styles.suggestionRow}>
									<Text style={styles.suggestionBullet}>•</Text>
									<Text style={styles.suggestionText}>{item.text}</Text>
								</View>
							))}
						</View>
					</SectionCard>
					<SectionCard>
						<SectionTitle
							description="Past and current occurrences only, newest first."
							title="Recent transactions"
						/>
						{overviewSummary.statementRows.length === 0 ? (
							<EmptyState
								body="As dated income and expenses land, they will show up here like a simple bank statement."
								title="No recent transactions yet"
							/>
						) : (
							<View style={styles.statementList}>
								{overviewSummary.statementRows.slice(0, 12).map((row) => (
									<StatementItem
										currencyCode={currencyCode}
										key={row.id}
										locale={locale}
										row={row}
										styles={styles}
									/>
								))}
							</View>
						)}
					</SectionCard>
				</>
			)}
		</ScreenContainer>
	);
}

function createStyles(theme: AppTheme) {
	return StyleSheet.create({
		barGroup: {
			gap: 12,
		},
		barHeader: {
			alignItems: 'center',
			flexDirection: 'row',
			justifyContent: 'space-between',
		},
		barLabel: {
			color: theme.textPrimary,
			fontSize: 16,
			fontWeight: '700',
		},
		barValue: {
			color: theme.textPrimary,
			fontSize: 15,
			fontWeight: '700',
		},
		legend: {
			gap: 8,
		},
		legendDot: {
			borderRadius: 999,
			height: 10,
			width: 10,
		},
		legendLabel: {
			color: theme.textSecondary,
			fontSize: 13,
			fontWeight: '600',
		},
		legendLeft: {
			alignItems: 'center',
			flexDirection: 'row',
			gap: 8,
		},
		legendRow: {
			alignItems: 'center',
			flexDirection: 'row',
			justifyContent: 'space-between',
		},
		legendValue: {
			color: theme.textPrimary,
			fontSize: 13,
			fontWeight: '700',
		},
		rangeLabel: {
			color: theme.textMuted,
			fontSize: 14,
			fontWeight: '600',
		},
		segment: {
			height: '100%',
		},
		spendingMoney: {
			color: theme.textPrimary,
			fontSize: 36,
			fontWeight: '900',
		},
		stack: {
			borderRadius: 999,
			flexDirection: 'row',
			height: 18,
			overflow: 'hidden',
		},
		statementAmount: {
			color: theme.textPrimary,
			fontSize: 15,
			fontWeight: '800',
		},
		statementBody: {
			color: theme.textMuted,
			fontSize: 13,
			lineHeight: 18,
		},
		statementCopy: {
			flex: 1,
			gap: 4,
		},
		statementList: {
			gap: 12,
		},
		statementRow: {
			alignItems: 'flex-start',
			backgroundColor: theme.surfaceAlt,
			borderColor: theme.border,
			borderRadius: 22,
			borderWidth: 1,
			flexDirection: 'row',
			gap: 12,
			justifyContent: 'space-between',
			padding: 14,
		},
		statementTitle: {
			color: theme.textPrimary,
			fontSize: 15,
			fontWeight: '700',
		},
		statementTitleRow: {
			alignItems: 'center',
			flexDirection: 'row',
			flexWrap: 'wrap',
			gap: 8,
		},
		suggestionBullet: {
			color: theme.primaryStrong,
			fontSize: 18,
			lineHeight: 20,
			marginTop: 1,
		},
		suggestionList: {
			gap: 10,
		},
		suggestionRow: {
			flexDirection: 'row',
			gap: 10,
		},
		suggestionText: {
			color: theme.textSecondary,
			flex: 1,
			fontSize: 14,
			lineHeight: 21,
		},
		track: {
			backgroundColor: theme.surfaceAlt,
			borderColor: theme.border,
			borderRadius: 999,
			borderWidth: 1,
			height: 18,
			overflow: 'hidden',
		},
	});
}
