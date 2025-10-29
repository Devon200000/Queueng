$(document).ready(function() {
            const dateFrom = $('#date_from');
            const dateTo = $('#date_to');
            if (dateFrom.length && dateTo.length) {
                dateFrom.on('change', update_esp_report);
                dateTo.on('change', update_esp_report);
                generate_data(); // Initial data load
            }
        });

        function generate_data() {
            // Default to today's date
            const today = new Date().toISOString().split('T')[0];
            const dateFrom = $('#date_from').val() || today;
            const dateTo = $('#date_to').val() || today;

            if (!dateFrom || !dateTo) {
                alert('Please select both start and end dates.');
                return;
            }

            $.get(`/rep_over_reports?date=${dateFrom},${dateTo}`, function(data) {
                console.log('Received data:', data); // Debug log

                const { summary, timeRows } = data;

                // Ticket Summary
                const unservedTickets = summary?.unserved_tickets ?? 0;
                const servedTickets = summary?.served_tickets ?? 0;
                const totalSum = summary?.total_sum ?? 0;
                const finish = summary?.finish ?? 0;
                const held = summary?.held ?? 0;
                const forwarded = summary?.forwarded ?? 0;
                const cancelledSum = summary?.cancelled_sum ?? 0;
                const noShowSum = summary?.no_show_sum ?? 0;
                const incompleteSum = summary?.incomplete_sum ?? 0;
                const othersSum = summary?.others_sum ?? 0;

                $('#ticket-table tbody').html(`
                    <tr>
                        <td>Unserved Tickets</td>
                        <td>${unservedTickets}</td>
                        <td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td>
                    </tr>
                    <tr>
                        <td>Served Tickets</td>
                        <td>${servedTickets}</td>
                        <td>${finish}</td>
                        <td>${held}</td>
                        <td>${forwarded}</td>
                        <td>${cancelledSum}</td>
                        <td>${noShowSum}</td>
                        <td>${incompleteSum}</td>
                        <td>${othersSum}</td>
                    </tr>
                    <tr class="total">
                        <td>Total</td>
                        <td><span>${totalSum}</span></td>
                        <td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td>
                    </tr>
                `);

                // Time Summary
                const timeData = timeRows?.[0] ?? {};
                const totalAvgWaiting = timeData.total_avg_waiting !== '00:00:00' ? timeData.total_avg_waiting : '--';
                const totalAvgDuration = timeData.total_avg_duration !== '00:00:00' ? timeData.total_avg_duration : '--';
                const totalAvgLeadTime = timeData.total_avg_lead_time !== '00:00:00' ? timeData.total_avg_lead_time : '--';
                const totalShortestDuration = timeData.total_shortest_duration !== '00:00:00' ? timeData.total_shortest_duration : '--';
                const totalLongestDuration = timeData.total_longest_duration !== '00:00:00' ? timeData.total_longest_duration : '--';
                const totalShortestWaiting = timeData.total_shortest_waiting !== '00:00:00' ? timeData.total_shortest_waiting : '--';
                const totalLongestWaiting = timeData.total_longest_waiting !== '00:00:00' ? timeData.total_longest_waiting : '--';

                $('#time-table tbody').html(`
                    <tr>
                        <td>Total</td>
                        <td>${totalAvgWaiting}</td>
                        <td>${totalAvgDuration}</td>
                        <td>${totalAvgLeadTime}</td>
                        <td>${totalShortestDuration}</td>
                        <td>${totalLongestDuration}</td>
                        <td>${totalShortestWaiting}</td>
                        <td>${totalLongestWaiting}</td>
                    </tr>
                `);
            }).fail(function(jqXHR, textStatus, errorThrown) {
                console.error('Error fetching report data:', textStatus, errorThrown);
                alert('Failed to load report data. Please try again.');
                $('#ticket-table tbody').html('<tr><td colspan="9">Error loading data</td></tr>');
                $('#time-table tbody').html('<tr><td colspan="8">Error loading data</td></tr>');
            });
        }

        function update_esp_report() {
            const dateFrom = $('#date_from').val();
            const dateTo = $('#date_to').val();

            if (!dateFrom || !dateTo) {
                alert('Please select both start and end dates.');
                return;
            }

            $.get(`/rep_over_reports?date=${dateFrom},${dateTo}`, function(data) {
                console.log('Updating report with data:', data);
                const { summary, timeRows } = data;

                // Ticket Summary
                const unservedTickets = summary?.unserved_tickets ?? 0;
                const servedTickets = summary?.served_tickets ?? 0;
                const totalSum = summary?.total_sum ?? 0;
                const finish = summary?.finish ?? 0;
                const held = summary?.held ?? 0;
                const forwarded = summary?.forwarded ?? 0;
                const cancelledSum = summary?.cancelled_sum ?? 0;
                const noShowSum = summary?.no_show_sum ?? 0;
                const incompleteSum = summary?.incomplete_sum ?? 0;
                const othersSum = summary?.others_sum ?? 0;

                $('#ticket-table tbody').html(`
                    <tr>
                        <td>Unserved Tickets</td>
                        <td>${unservedTickets}</td>
                        <td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td>
                    </tr>
                    <tr>
                        <td>Served Tickets</td>
                        <td>${servedTickets}</td>
                        <td>${finish}</td>
                        <td>${held}</td>
                        <td>${forwarded}</td>
                        <td>${cancelledSum}</td>
                        <td>${noShowSum}</td>
                        <td>${incompleteSum}</td>
                        <td>${othersSum}</td>
                    </tr>
                    <tr class="total">
                        <td>Total</td>
                        <td><span>${totalSum}</span></td>
                        <td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td><td>--</td>
                    </tr>
                `);

                // Time Summary
                const timeData = timeRows?.[0] ?? {};
                const totalAvgWaiting = timeData.total_avg_waiting !== '00:00:00' ? timeData.total_avg_waiting : '--';
                const totalAvgDuration = timeData.total_avg_duration !== '00:00:00' ? timeData.total_avg_duration : '--';
                const totalAvgLeadTime = timeData.total_avg_lead_time !== '00:00:00' ? timeData.total_avg_lead_time : '--';
                const totalShortestDuration = timeData.total_shortest_duration !== '00:00:00' ? timeData.total_shortest_duration : '--';
                const totalLongestDuration = timeData.total_longest_duration !== '00:00:00' ? timeData.total_longest_duration : '--';
                const totalShortestWaiting = timeData.total_shortest_waiting !== '00:00:00' ? timeData.total_shortest_waiting : '--';
                const totalLongestWaiting = timeData.total_longest_waiting !== '00:00:00' ? timeData.total_longest_waiting : '--';

                $('#time-table tbody').html(`
                    <tr>
                        <td>Total</td>
                        <td>${totalAvgWaiting}</td>
                        <td>${totalAvgDuration}</td>
                        <td>${totalAvgLeadTime}</td>
                        <td>${totalShortestDuration}</td>
                        <td>${totalLongestDuration}</td>
                        <td>${totalShortestWaiting}</td>
                        <td>${totalLongestWaiting}</td>
                    </tr>
                `);
            }).fail(function(jqXHR, textStatus, errorThrown) {
                console.error('Error fetching report data:', textStatus, errorThrown);
                alert('Failed to load report data. Please try again.');
                $('#ticket-table tbody').html('<tr><td colspan="9">Error loading data</td></tr>');
                $('#time-table tbody').html('<tr><td colspan="8">Error loading data</td></tr>');
            });
        }