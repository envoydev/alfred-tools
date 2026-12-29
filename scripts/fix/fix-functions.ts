export * from './registration.ts';
export * from './machine.ts';
export * from './keys.ts';
export * from './helper-foreign.ts';
export * from './helper-foreign-file.ts';
export * from './paths.ts';
export * from './lists.ts';
export * from './rename.ts';
export * from './key-env.ts';
export * from './always-load.ts';
export * from './key-to-launcher.ts';
export * from './sign-in-name.ts';
export * from './atlassian-v2.ts';
export * from './cursor-bridge.ts';
export * from './moved-project.ts';
export * from './retired-server.ts';
export * from './macos-config.ts';
export * from './start-timeout.ts';
export * from './serena-language-servers.ts';
import { appiumSdkEnvDetect, appiumSdkEnvFix, playwrightWebmcpDetect, playwrightWebmcpFix, serenaContextDetect, serenaContextFix, serenaTelemetryDetect, serenaTelemetryFix, serenaWindowsHomeDetect, serenaWindowsHomeFix, tokenSyncDetect, tokenSyncFix, uvxPythonDetect, uvxPythonFix, windowsArmPythonDetect, windowsArmPythonFix, windowsMcpOneDetect, windowsNpxCmdDetect, windowsNpxCmdFix } from './registration.ts';
import { dataFolderIgnoreDetect, dataFolderIgnoreFix, lspBinaryDetect, lspBinaryFix, npxCacheEntryDetect, npxCacheEntryFix, retiredPluginDetect, retiredPluginFix } from './machine.ts';
import { helperMissingDetect, helperMissingFix, helperStaleDetect, helperStaleFix, keyToHelperDetect, keyToHelperFix, rootIgnoreDetect, rootIgnoreFix } from './keys.ts';
import { helperForeignDetect, helperForeignFix } from './helper-foreign.ts';
import { helperChildFolderDetect, mcpOrderDetect, mcpOrderFix, projectRelativePathDetect, projectRelativePathFix } from './paths.ts';
import { clientDriftDetect, clientDriftSteps, cursorFileDetect, listImportDetect, listImportSteps, readGuardDetect, readGuardSteps, serenaBaseModesDetect, serenaBaseModesSteps, serenaProjectFolderDetect, serenaProjectFolderSteps } from './lists.ts';
import { projectMovedDetect, projectMovedSteps } from './moved-project.ts';
import { rootMoveDetect, rootMoveFix, rootRepointDetect, rootRepointFix } from './rename.ts';
import { context7KeyEnvDetect, context7KeyEnvFix, sentryAuthEnvDetect, sentryAuthEnvFix } from './key-env.ts';
import { context7AlwaysLoadDetect, context7AlwaysLoadFix } from './always-load.ts';
import { keyToLauncherCursorSteps, keyToLauncherDetect, keyToLauncherFix } from './key-to-launcher.ts';
import { signInNameCursorSteps, signInNameDetect, signInNameFix } from './sign-in-name.ts';
import { atlassianV2CursorSteps, atlassianV2Detect, atlassianV2Fix } from './atlassian-v2.ts';
import { cursorBridgeDetect, cursorBridgeSteps } from './cursor-bridge.ts';
import { retiredServerDetect } from './retired-server.ts';
import { helperForeignFileDetect, helperForeignFileSteps } from './helper-foreign-file.ts';
import { macosConfigDetect, macosConfigSteps } from './macos-config.ts';
import { startTimeoutDetect, startTimeoutSteps } from './start-timeout.ts';
import { serenaLanguageServersDetect, serenaLanguageServersFix } from './serena-language-servers.ts';
import type { Detector, FileSteps, MachineFix, RegistrationFix } from './types.ts';

// catalog/fixes.json names its `detect`, `fix` and `steps` functions; this is where they are found, each kind in a table of
// its own type. A row naming a function that is not exported here fails the catalog test, so a typo cannot ship.
export const DETECTORS: ReadonlyMap<string, Detector> = new Map<string, Detector>([
    ['rootMoveDetect', rootMoveDetect],
    ['rootRepointDetect', rootRepointDetect],
    ['serenaWindowsHomeDetect', serenaWindowsHomeDetect],
    ['uvxPythonDetect', uvxPythonDetect],
    ['windowsArmPythonDetect', windowsArmPythonDetect],
    ['windowsNpxCmdDetect', windowsNpxCmdDetect],
    ['playwrightWebmcpDetect', playwrightWebmcpDetect],
    ['appiumSdkEnvDetect', appiumSdkEnvDetect],
    ['serenaTelemetryDetect', serenaTelemetryDetect],
    ['tokenSyncDetect', tokenSyncDetect],
    ['context7KeyEnvDetect', context7KeyEnvDetect],
    ['context7AlwaysLoadDetect', context7AlwaysLoadDetect],
    ['sentryAuthEnvDetect', sentryAuthEnvDetect],
    ['keyToLauncherDetect', keyToLauncherDetect],
    ['signInNameDetect', signInNameDetect],
    ['atlassianV2Detect', atlassianV2Detect],
    ['cursorBridgeDetect', cursorBridgeDetect], ['projectMovedDetect', projectMovedDetect],
    ['serenaContextDetect', serenaContextDetect],
    ['serenaBaseModesDetect', serenaBaseModesDetect],
    ['serenaProjectFolderDetect', serenaProjectFolderDetect],
    ['helperForeignFileDetect', helperForeignFileDetect],
    ['listImportDetect', listImportDetect],
    ['retiredPluginDetect', retiredPluginDetect],
    ['lspBinaryDetect', lspBinaryDetect],
    ['retiredServerDetect', retiredServerDetect],
    ['readGuardDetect', readGuardDetect],
    ['startTimeoutDetect', startTimeoutDetect],
    ['clientDriftDetect', clientDriftDetect],
    ['cursorFileDetect', cursorFileDetect],
    ['windowsMcpOneDetect', windowsMcpOneDetect],
    ['dataFolderIgnoreDetect', dataFolderIgnoreDetect],
    ['npxCacheEntryDetect', npxCacheEntryDetect],
    ['keyToHelperDetect', keyToHelperDetect],
    ['helperForeignDetect', helperForeignDetect],
    ['helperMissingDetect', helperMissingDetect],
    ['helperStaleDetect', helperStaleDetect],
    ['rootIgnoreDetect', rootIgnoreDetect],
    ['projectRelativePathDetect', projectRelativePathDetect],
    ['mcpOrderDetect', mcpOrderDetect],
    ['helperChildFolderDetect', helperChildFolderDetect],
    ['macosConfigDetect', macosConfigDetect],
    ['serenaLanguageServersDetect', serenaLanguageServersDetect],
]);
export const REGISTRATION_FIXES: ReadonlyMap<string, RegistrationFix> = new Map<string, RegistrationFix>([
    ['rootRepointFix', rootRepointFix],
    ['serenaWindowsHomeFix', serenaWindowsHomeFix],
    ['uvxPythonFix', uvxPythonFix],
    ['windowsArmPythonFix', windowsArmPythonFix],
    ['windowsNpxCmdFix', windowsNpxCmdFix],
    ['playwrightWebmcpFix', playwrightWebmcpFix],
    ['appiumSdkEnvFix', appiumSdkEnvFix],
    ['serenaTelemetryFix', serenaTelemetryFix],
    ['tokenSyncFix', tokenSyncFix],
    ['context7KeyEnvFix', context7KeyEnvFix],
    ['context7AlwaysLoadFix', context7AlwaysLoadFix],
    ['sentryAuthEnvFix', sentryAuthEnvFix],
    ['keyToLauncherFix', keyToLauncherFix],
    ['signInNameFix', signInNameFix],
    ['atlassianV2Fix', atlassianV2Fix],
    ['serenaContextFix', serenaContextFix],
    ['keyToHelperFix', keyToHelperFix],
    ['helperForeignFix', helperForeignFix],
    ['projectRelativePathFix', projectRelativePathFix],
]);
export const MACHINE_FIXES: ReadonlyMap<string, MachineFix> = new Map<string, MachineFix>([
    ['rootMoveFix', rootMoveFix],
    ['retiredPluginFix', retiredPluginFix],
    ['lspBinaryFix', lspBinaryFix],
    ['dataFolderIgnoreFix', dataFolderIgnoreFix],
    ['npxCacheEntryFix', npxCacheEntryFix],
    ['helperMissingFix', helperMissingFix],
    ['helperStaleFix', helperStaleFix],
    ['rootIgnoreFix', rootIgnoreFix],
    ['mcpOrderFix', mcpOrderFix],
    ['serenaLanguageServersFix', serenaLanguageServersFix],
]);
export const FILE_STEPS: ReadonlyMap<string, FileSteps> = new Map<string, FileSteps>([
    ['serenaBaseModesSteps', serenaBaseModesSteps],
    ['serenaProjectFolderSteps', serenaProjectFolderSteps],
    ['helperForeignFileSteps', helperForeignFileSteps],
    ['listImportSteps', listImportSteps],
    ['readGuardSteps', readGuardSteps],
    ['startTimeoutSteps', startTimeoutSteps],
    ['clientDriftSteps', clientDriftSteps],
    ['keyToLauncherCursorSteps', keyToLauncherCursorSteps],
    ['signInNameCursorSteps', signInNameCursorSteps],
    ['atlassianV2CursorSteps', atlassianV2CursorSteps],
    ['cursorBridgeSteps', cursorBridgeSteps],
    ['projectMovedSteps', projectMovedSteps],
    ['macosConfigSteps', macosConfigSteps],
]);
