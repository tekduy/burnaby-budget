import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import {
	Button,
	ChoiceChips,
	ScreenContainer,
	SectionCard,
	SectionTitle,
} from '../components/ui';
import { useAppTheme } from '../context/AppThemeContext';
import { useBudgetData } from '../context/BudgetDataContext';
import { useToast } from '../context/ToastContext';
import * as repository from '../data/repository';
import type { BackupPayload } from '../domain/types';
import {
	THEME_MODE_OPTIONS,
	THEME_OPTIONS,
	isThemeName,
	isThemePreference,
	type AppTheme,
} from '../theme';

function isBackupPayload(value: unknown): value is BackupPayload {
	if (!value || typeof value !== 'object') {
		return false;
	}

	const candidate = value as Partial<BackupPayload>;
	const isSupportedVersion = candidate.version === 1 || candidate.version === 2;
	const hasSavingsAmount =
		candidate.version !== 2 ||
		(typeof candidate.savingsAmountCents === 'number' && Number.isFinite(candidate.savingsAmountCents));

	return (
		isSupportedVersion &&
		typeof candidate.exportedAt === 'string' &&
		isThemeName(candidate.themeName) &&
		(candidate.themePreference === undefined || isThemePreference(candidate.themePreference)) &&
		Array.isArray(candidate.categories) &&
		Array.isArray(candidate.entries) &&
		hasSavingsAmount
	);
}

function parseBackupPayloadText(text: string): BackupPayload {
	const trimmed = text.trim();

	if (!trimmed) {
		throw new Error('That file is empty.');
	}

	if (/^<!doctype html/i.test(trimmed) || /^<html/i.test(trimmed)) {
		throw new Error('That file looks like an HTML page, not a Burnaby Budget backup.');
	}

	let parsed: unknown;

	try {
		parsed = JSON.parse(trimmed);
	} catch {
		throw new Error('That file is not valid JSON.');
	}

	if (!isBackupPayload(parsed)) {
		throw new Error('That file does not look like a valid Burnaby Budget backup.');
	}

	return parsed;
}

async function readPickedText(asset: DocumentPicker.DocumentPickerAsset) {
	if (Platform.OS === 'web' && asset.file) {
		return asset.file.text();
	}

	if (Platform.OS === 'web') {
		const response = await fetch(asset.uri);
		const contentType = response.headers.get('content-type') ?? '';

		if (!response.ok) {
			throw new Error('The selected file could not be read.');
		}

		if (contentType.includes('text/html')) {
			throw new Error('The browser returned an HTML page instead of a backup file.');
		}

		return response.text();
	}

	return FileSystem.readAsStringAsync(asset.uri, {
		encoding: FileSystem.EncodingType.UTF8,
	});
}

export function SettingsScreen() {
	const {
		theme,
		selectedTheme,
		setSelectedTheme,
		setThemePreference,
		themePreference,
	} = useAppTheme();
	const styles = createStyles(theme);
	const { showToast } = useToast();
	const { refresh } = useBudgetData();
	const [isBusy, setIsBusy] = useState(false);

	const updateTheme = async (themeName: typeof selectedTheme) => {
		try {
			await setSelectedTheme(themeName);
			showToast({ message: `Theme set to ${themeName === 'donald' ? 'Donald' : 'Courtney'}.`, tone: 'success' });
		} catch (error) {
			showToast({ message: error instanceof Error ? error.message : 'Theme update failed.', tone: 'error' });
		}
	};

	const updateThemePreference = async (preference: typeof themePreference) => {
		try {
			await setThemePreference(preference);
			showToast({
				message:
					preference === 'system'
						? 'Appearance set to System.'
						: `Appearance set to ${preference === 'light' ? 'Light' : 'Dark'}.`,
				tone: 'success',
			});
		} catch (error) {
			showToast({ message: error instanceof Error ? error.message : 'Appearance update failed.', tone: 'error' });
		}
	};

	const exportBackup = async () => {
		setIsBusy(true);

		try {
			const payload = await repository.getBackupPayload();
			const json = JSON.stringify(payload, null, 2);
			const dateStamp = payload.exportedAt.slice(0, 10);
			const fileName = `burnaby-budget-backup-${dateStamp}.json`;

			if (Platform.OS === 'web') {
				const blob = new Blob([json], { type: 'application/json' });
				const url = URL.createObjectURL(blob);
				const anchor = document.createElement('a');
				anchor.href = url;
				anchor.download = fileName;
				document.body.appendChild(anchor);
				anchor.click();
				anchor.remove();
				URL.revokeObjectURL(url);
				showToast({ message: 'Backup downloaded.', tone: 'success' });
			} else {
				const targetUri = `${FileSystem.documentDirectory ?? ''}${fileName}`;
				await FileSystem.writeAsStringAsync(targetUri, json, {
					encoding: FileSystem.EncodingType.UTF8,
				});

				if (await Sharing.isAvailableAsync()) {
					await Sharing.shareAsync(targetUri, {
						dialogTitle: 'Export Burnaby Budget backup',
						mimeType: 'application/json',
					});
					showToast({ message: 'Backup ready to share.', tone: 'success' });
				} else {
					showToast({ message: 'Backup saved to the app documents folder.', tone: 'success' });
				}
			}
		} catch (error) {
			showToast({ message: error instanceof Error ? error.message : 'Backup export failed.', tone: 'error' });
		} finally {
			setIsBusy(false);
		}
	};

	const importBackup = async () => {
		setIsBusy(true);

		try {
			const result = await DocumentPicker.getDocumentAsync({
				copyToCacheDirectory: true,
				type: 'application/json',
			});

			if (result.canceled || !result.assets?.[0]) {
				showToast({ message: 'Import canceled.', tone: 'info' });
				return;
			}

			const text = await readPickedText(result.assets[0]);
			const parsed = parseBackupPayloadText(text);

			await repository.importBackupData(parsed);
			await setSelectedTheme(parsed.themeName);
			await setThemePreference(parsed.themePreference ?? 'system');
			await refresh();
			showToast({ message: 'Backup restored.', tone: 'success' });
		} catch (error) {
			showToast({ message: error instanceof Error ? error.message : 'Backup import failed.', tone: 'error' });
		} finally {
			setIsBusy(false);
		}
	};

	return (
		<ScreenContainer>
			<SectionCard>
				<SectionTitle
					title="Theme"
				/>
				<ChoiceChips
					onChange={(value) => {
						void updateTheme(value);
					}}
					options={THEME_OPTIONS}
					selected={selectedTheme}
				/>
			</SectionCard>
			<SectionCard>
				<SectionTitle title="Appearance" />
				<ChoiceChips
					onChange={(value) => {
						void updateThemePreference(value);
					}}
					options={THEME_MODE_OPTIONS}
					selected={themePreference}
				/>
			</SectionCard>
			<SectionCard>
				<SectionTitle title="Backup" />
				<View style={styles.actions}>
					<Button disabled={isBusy} label="Export backup" onPress={() => void exportBackup()} />
					<Button disabled={isBusy} label="Import backup" onPress={() => void importBackup()} tone="secondary" />
				</View>
			</SectionCard>
		</ScreenContainer>
	);
}

function createStyles(theme: AppTheme) {
	return StyleSheet.create({
		actions: {
			gap: 10,
		},
	});
}
