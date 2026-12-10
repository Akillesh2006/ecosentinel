import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IndiaNetworkMap } from './IndiaNetworkMap';
import type { LocationDetail } from '../../types';

const makeLocation = (id: number, name: string, locality: string, lat: number, lon: number): LocationDetail => ({
  id,
  name,
  locality,
  country_code: 'IN',
  coordinates: { latitude: lat, longitude: lon },
  sensors: [],
  provider: 'OpenAQ',
  is_monitor: true,
});

describe('IndiaNetworkMap', () => {
  it('starts in full India view and syncs focused hub to selectedLocation', () => {
    const delhi = makeLocation(6254664, 'NSUT Jaffarpur, Delhi - DPCC', 'Delhi', 28.61, 77.21);
    render(<IndiaNetworkMap selectedLocation={delhi} onExploreStations={vi.fn()} />);

    expect(screen.getByText('India (IN)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset View/i })).not.toBeInTheDocument();
    expect(screen.getByText('Delhi NCR, Delhi')).toBeInTheDocument();
  });

  it('resets zoom when selectedLocation changes after zooming a hub', () => {
    const delhi = makeLocation(6254664, 'NSUT Jaffarpur, Delhi - DPCC', 'Delhi', 28.61, 77.21);
    const bengaluru = makeLocation(6206921, 'Koramangala', 'Bengaluru', 12.93, 77.62);

    const { rerender } = render(<IndiaNetworkMap selectedLocation={delhi} onExploreStations={vi.fn()} />);

    const kolkataHub = screen.getByRole('button', { name: /Kolkata/i });
    fireEvent.click(kolkataHub);
    expect(screen.getByRole('button', { name: /Reset View/i })).toBeInTheDocument();

    rerender(<IndiaNetworkMap selectedLocation={bengaluru} onExploreStations={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Reset View/i })).not.toBeInTheDocument();
    expect(screen.getByText('India (IN)')).toBeInTheDocument();
  });
});
