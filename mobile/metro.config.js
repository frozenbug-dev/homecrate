const { getDefaultConfig } = require('expo/metro-config')
const { withUnistylesConfig } = require('react-native-unistyles/metro')

// Unistyles resolves `react-native` imports to its own components (replaces the
// deprecated Babel plugin). Keep it the last wrapper: it wraps `resolveRequest`.
module.exports = withUnistylesConfig(getDefaultConfig(__dirname))
