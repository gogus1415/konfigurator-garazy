import { describe, expect, it } from 'vitest';
import { iframeHeight, isMobile, parseMessage } from './logic';

describe('embed logic', () => {
  it('accepts only configurator messages of known types', () => {
    expect(
      parseMessage({ source: 'garage-configurator', type: 'inquiry_sent', number: 'X-1' }),
    ).toEqual({
      type: 'inquiry_sent',
      data: { number: 'X-1' },
    });
    expect(parseMessage({ source: 'other', type: 'resize' })).toBeNull();
    expect(parseMessage({ source: 'garage-configurator', type: 'eval' })).toBeNull();
    expect(parseMessage('resize')).toBeNull();
    expect(parseMessage(null)).toBeNull();
  });

  it('sizes the iframe for desktop and mobile', () => {
    expect(isMobile(390)).toBe(true);
    expect(isMobile(1200)).toBe(false);
    expect(iframeHeight(1200, 900)).toBe(720);
    expect(iframeHeight(1200, 500)).toBe(560);
    expect(iframeHeight(2400, 1400)).toBe(900);
    expect(iframeHeight(390, 844)).toBe(675);
    expect(iframeHeight(390, 500)).toBe(520);
  });

  it('grows when content needs more room, with a cap', () => {
    expect(iframeHeight(1200, 900, 1100)).toBe(1100);
    expect(iframeHeight(1200, 900, 99999)).toBe(2000);
  });
});
