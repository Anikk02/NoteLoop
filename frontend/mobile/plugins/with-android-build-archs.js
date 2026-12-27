const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withAndroidBuildArchs(config) {
  const archs = (process.env.EXPO_ANDROID_BUILD_ARCHS || '')
    .split(',')
    .map((arch) => arch.trim())
    .filter(Boolean);
  if (!archs.length) return config;

  return withGradleProperties(config, (config) => {
    const properties = config.modResults;
    const architectures = properties.find(
      (property) => property.type === 'property' && property.key === 'reactNativeArchitectures',
    );
    if (architectures) {
      architectures.value = archs.join(',');
    } else {
      properties.push({
        type: 'property',
        key: 'reactNativeArchitectures',
        value: archs.join(','),
      });
    }
    return config;
  });
};
